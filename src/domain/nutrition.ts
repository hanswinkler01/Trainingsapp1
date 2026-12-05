import type { Meal, NutritionGoals } from './types';

/** Standard-Tagesziele (anpassbar in der App). */
export const DEFAULT_NUTRITION_GOALS: NutritionGoals = { kcal: 2500, proteinG: 150, carbsG: 250, fatG: 80 };

/** Mahlzeiten eines Tages (ISO-Datum). */
export function mealsOfDay(meals: Meal[], dateISO: string): Meal[] {
  return meals.filter((m) => m.date === dateISO);
}

export interface MacroSum {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export function sumMeals(meals: Meal[]): MacroSum {
  return meals.reduce(
    (sum, m) => ({ kcal: sum.kcal + m.kcal, proteinG: sum.proteinG + m.proteinG, carbsG: sum.carbsG + m.carbsG, fatG: sum.fatG + m.fatG }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

/** Verbleibendes Tagesziel (negativ = überschritten). */
export function remainingGoals(goals: NutritionGoals, todaysMeals: Meal[]): MacroSum {
  const sum = sumMeals(todaysMeals);
  return {
    kcal: goals.kcal - sum.kcal,
    proteinG: goals.proteinG - sum.proteinG,
    carbsG: goals.carbsG - sum.carbsG,
    fatG: goals.fatG - sum.fatG,
  };
}

/** true, wenn ein Makro das Ziel überschreitet. */
export function isOverGoal(goals: NutritionGoals, todaysMeals: Meal[]): boolean {
  const sum = sumMeals(todaysMeals);
  return sum.kcal > goals.kcal || sum.proteinG > goals.proteinG || sum.carbsG > goals.carbsG || sum.fatG > goals.fatG;
}
