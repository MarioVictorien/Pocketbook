import type { CategoryIcon, CategoryItem, CategoryKind, StoredRecord } from './schemas.ts';

// Version commune des catégories par défaut : client et serveur les créent chacun de leur côté.
export const SEED_VERSION = 'seed';

export const OTHER_EXPENSES_ID = 'category-other-expenses';
export const OTHER_INCOME_ID = 'category-other-income';

function defaultCategory(
  id: string,
  name: string,
  kind: CategoryKind,
  icon: CategoryIcon,
): CategoryItem {
  return { id, data: { name, kind, icon, budget: null, createdAt: 0 } };
}

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  defaultCategory('category-groceries', 'Courses', 'expense', 'basket'),
  defaultCategory('category-eating-out', 'Restaurants', 'expense', 'utensils'),
  defaultCategory('category-housing', 'Logement', 'expense', 'home'),
  defaultCategory('category-utilities', 'Factures', 'expense', 'bolt'),
  defaultCategory('category-transport', 'Transport', 'expense', 'car'),
  defaultCategory('category-health', 'Santé', 'expense', 'heart'),
  defaultCategory('category-leisure', 'Loisirs', 'expense', 'party'),
  defaultCategory(OTHER_EXPENSES_ID, 'Autres dépenses', 'expense', 'tag'),
  defaultCategory('category-salary', 'Salaire', 'income', 'briefcase'),
  defaultCategory('category-freelance', 'Activité indépendante', 'income', 'trending'),
  defaultCategory('category-gifts', 'Cadeaux reçus', 'income', 'gift'),
  defaultCategory(OTHER_INCOME_ID, 'Autres revenus', 'income', 'wallet'),
];

export function isProtectedCategory(categoryId: string): boolean {
  return categoryId === OTHER_EXPENSES_ID || categoryId === OTHER_INCOME_ID;
}

export function fallbackCategoryId(kind: CategoryKind): string {
  if (kind === 'expense') {
    return OTHER_EXPENSES_ID;
  }
  return OTHER_INCOME_ID;
}

export function defaultCategoryRecords(): StoredRecord[] {
  return DEFAULT_CATEGORIES.map((category) => ({
    id: category.id,
    kind: 'category',
    version: SEED_VERSION,
    updatedAt: 0,
    deleted: false,
    data: category.data,
  }));
}
