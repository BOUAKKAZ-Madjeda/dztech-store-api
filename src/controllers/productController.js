import mongoose from "mongoose";
import Product from "../models/Product.js";

const FIELDS = ["name", "description", "price", "category", "imageUrl", "stock", "badge"];
const pick = (body = {}) =>
  Object.fromEntries(FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));

const checkId = (id, res) => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ message: "Invalid product ID" });
    return false;
  }
  return true;
};

// id تاع المستخدم الحالي (من الـJWT اللي حطو الـmiddleware في req.user)
const currentUserId = (req) =>
  String(req.user?.id || req.user?._id || req.userId || "");

// البائع يقدر يعدل/يمسح غير منتجاتو. المنتجات القديمة (بلا seller) تبقى مسموحة.
const canModify = (product, req, res) => {
  if (product.seller && String(product.seller) !== currentUserId(req)) {
    res.status(403).json({ message: "You can only modify your own products" });
    return false;
  }
  return true;
};

export async function getProducts(_req, res) {
  const products = await Product.find().sort({ createdAt: 1 });
  res.status(200).json(products);
}

export async function getProduct(req, res) {
  if (!checkId(req.params.id, res)) return;
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.status(200).json(product);
}

export async function createProduct(req, res) {
  // seller يجي من التوكن، ماشي من body
  const product = await Product.create({
    ...pick(req.body),
    seller: currentUserId(req) || null,
  });
  res.status(201).json(product);
}

export async function updateProduct(req, res) {
  if (!checkId(req.params.id, res)) return;
  const data = pick(req.body);
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ message: "No valid fields to update" });
  }

  const existing = await Product.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: "Product not found" });
  if (!canModify(existing, req, res)) return;

  const product = await Product.findByIdAndUpdate(req.params.id, data, {
    new: true,
    runValidators: true,
  });
  res.status(200).json(product);
}

export async function deleteProduct(req, res) {
  if (!checkId(req.params.id, res)) return;

  const existing = await Product.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: "Product not found" });
  if (!canModify(existing, req, res)) return;

  await existing.deleteOne();
  res.status(200).json({ message: "Product deleted" });
}