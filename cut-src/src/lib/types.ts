export type Slot = '아침' | '점심' | '저녁' | '간식';
export interface Nutri { kcal: number; protein: number; carbs: number; fat: number; sodiumMg: number }
export interface FoodItem extends Nutri { id: string; name: string; qtyLabel: string; matched: boolean }
export interface DraftItem { id: string; name: string; qtyLabel: string; matched: boolean; mult: number; base: Nutri }
export interface Meal { id: string; date: string; time: string; slot: Slot; title: string; items: FoodItem[] }
export interface Fav { id: string; title: string; items: FoodItem[] }
