import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { isSellerEmail } from "../utils/roles.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// صيغة السجل التجاري الجزائري القياسية (رقم الولاية من 01 لـ 58 + حرف A أو B + 7 أرقام)
const RC_REGEX = /^(0[1-9]|[1-4][0-9]|5[0-8])[AB]\d{7}$/i;

export async function register(req, res) {
  const { name, email, password, role: requestedRole, commercialRegister } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ message: "name, email and password are required" });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ message: "Invalid email format" });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }

  // Optional account type chosen at sign-up ("customer" by default)
  if (requestedRole !== undefined && !["customer", "seller"].includes(requestedRole)) {
    return res.status(400).json({ message: 'role must be "customer" or "seller"' });
  }

  // التحقق من دور المستخدم وشرط السجل التجاري النظامي للبائعين الجدد
  let role = "customer";
  let cleanRC = undefined;

  if (isSellerEmail(email)) {
    role = "seller";
  } else if (requestedRole === "seller") {
    if (!commercialRegister) {
      return res.status(400).json({
        message: "رقم السجل التجاري إجباري لتسجيل حساب بائع",
      });
    }

    cleanRC = String(commercialRegister).trim().toUpperCase();
    if (!RC_REGEX.test(cleanRC)) {
      return res.status(400).json({
        message: "رقم السجل التجاري غير صالح. الصيغة المطلوبة: رقم الولاية + A أو B + 7 أرقام (مثال: 16A1234567)",
      });
    }
    role = "seller";
  }

  const exists = await User.findOne({ email: String(email).toLowerCase() });
  if (exists) {
    return res.status(409).json({ message: "Email already registered" });
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      commercialRegister: role === "seller" ? cleanRC : undefined,
    });
    return res.status(201).json({ message: "User registered", user });
  } catch (err) {
    if (err.code === 11000) {
      // التحقق إذا كان الخطأ بسبب تكرار السجل التجاري أو البريد الإلكتروني
      if (err.keyPattern && err.keyPattern.commercialRegister) {
        return res.status(409).json({ message: "رقم السجل التجاري مستخدم مسبقاً لحساب آخر" });
      }
      return res.status(409).json({ message: "Email already registered" });
    }
    throw err;
  }
}

export async function login(req, res) {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: "email and password are required" });
  }

  const user = await User.findOne({ email: String(email).toLowerCase() });
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  // Accounts created before roles existed are promoted if their email is a seller email
  if (isSellerEmail(user.email) && user.role !== "seller") {
    user.role = "seller";
    await user.save();
  }

  const token = jwt.sign(
    { id: user._id.toString(), email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1h", algorithm: "HS256" }
  );

  return res.status(200).json({ token, user });
}