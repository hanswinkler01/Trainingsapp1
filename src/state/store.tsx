import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { generatePlan } from '../domain/planGenerator';
import { loadState, saveState, resetState } from '../domain/storage';
import type { AppState, CompletedWorkout, Meal, Measurement, NutritionGoals, Profile } from '../domain/types';

type Action =
  | { type: 'onboarding'; profile: Profile }
  | { type: 'workout'; workout: CompletedWorkout }
  | { type: 'measurement'; measurement: Measurement }
  | { type: 'override'; date: string; planDayIndex: number | null }
  | { type: 'import'; state: AppState }
  | { type: 'importLegacy'; workouts: CompletedWorkout[] }
  | { type: 'meal'; meal: Meal }
  | { type: 'nutritionGoals'; goals: NutritionGoals }
  | { type: 'reset' };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'onboarding':
      return { ...state, profile: action.profile, plan: generatePlan(action.profile) };
    case 'workout':
      return { ...state, completed: [...state.completed, action.workout] };
    case 'measurement':
      return { ...state, measurements: [...state.measurements, action.measurement] };
    case 'override': {
      const overrides = { ...state.overrides };
      if (action.planDayIndex === null) delete overrides[action.date];
      else overrides[action.date] = action.planDayIndex;
      return { ...state, overrides };
    }
    case 'import':
      return action.state;
    case 'importLegacy':
      return { ...state, completed: [...state.completed, ...action.workouts] };
    case 'meal':
      return { ...state, meals: [...state.meals, action.meal] };
    case 'nutritionGoals':
      return { ...state, nutritionGoals: action.goals };
    case 'reset':
      return resetState();
  }
}

interface Store {
  state: AppState;
  completeOnboarding: (profile: Profile) => void;
  completeWorkout: (workout: CompletedWorkout) => void;
  addMeasurement: (measurement: Measurement) => void;
  setOverride: (date: string, planDayIndex: number | null) => void;
  importState: (state: AppState) => void;
  importLegacy: (workouts: CompletedWorkout[]) => void;
  addMeal: (meal: Meal) => void;
  setNutritionGoals: (goals: NutritionGoals) => void;
  reset: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => loadState());

  useEffect(() => {
    saveState(state);
  }, [state]);

  const value = useMemo<Store>(
    () => ({
      state,
      completeOnboarding: (profile) => dispatch({ type: 'onboarding', profile }),
      completeWorkout: (workout) => dispatch({ type: 'workout', workout }),
      addMeasurement: (measurement) => dispatch({ type: 'measurement', measurement }),
      setOverride: (date, planDayIndex) => dispatch({ type: 'override', date, planDayIndex }),
      importState: (state) => dispatch({ type: 'import', state }),
      importLegacy: (workouts) => dispatch({ type: 'importLegacy', workouts }),
      addMeal: (meal) => dispatch({ type: 'meal', meal }),
      setNutritionGoals: (goals) => dispatch({ type: 'nutritionGoals', goals }),
      reset: () => dispatch({ type: 'reset' }),
    }),
    [state],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore muss innerhalb von StoreProvider verwendet werden');
  return ctx;
}
