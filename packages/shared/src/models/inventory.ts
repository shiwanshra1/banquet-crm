import { z } from "zod";

export const CommodityUnitSchema = z.enum(["kg", "g", "pcs", "liters", "bottles", "packets"]);
export type CommodityUnit = z.infer<typeof CommodityUnitSchema>;

export const CommoditySchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  category: z.enum(["protein", "dairy", "produce", "dry_goods", "beverage", "disposables"]),
  unit: CommodityUnitSchema,
  physicalStock: z.number().nonnegative(),
  reservedForEvents: z.number().nonnegative(),
  reorderThreshold: z.number().nonnegative(),
  unitCostInr: z.number().nonnegative(),
  shelfLifeDays: z.number().int().positive(),
  dailyHistory7d: z.array(z.number().nonnegative()),
});
export type Commodity = z.infer<typeof CommoditySchema>;

export const RecipeIngredientSchema = z.object({
  commodityId: z.string(),
  qtyPerUnit: z.number().positive(),
});
export type RecipeIngredient = z.infer<typeof RecipeIngredientSchema>;

export const MenuOrPackageItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  channel: z.enum(["cafe", "banquet_package"]),
  sellingPriceInr: z.number().nonnegative(),
  foodCostInr: z.number().nonnegative(),
  unitsSold30d: z.number().int().nonnegative(),
  ingredients: z.array(RecipeIngredientSchema),
});
export type MenuOrPackageItem = z.infer<typeof MenuOrPackageItemSchema>;

export const KnowledgeArticleSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.enum(["recipe_sop", "banquet_beo", "vendor_rates", "hygiene_checklist"]),
  updatedAt: z.string(),
  summary: z.string(),
  content: z.string(),
});
export type KnowledgeArticle = z.infer<typeof KnowledgeArticleSchema>;
