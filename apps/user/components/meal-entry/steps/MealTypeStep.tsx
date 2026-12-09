"use client";

import { motion } from "motion/react";
import { useMealDrawerStore } from "@/stores/mealDrawerStore";
import { mealTypeOptions } from "@/lib/const/const";
import { stepMotion } from "@/lib/motion";

const mealTypeConfig = {
  breakfast: {
    label: "조식",
    emoji: "🌅",
  },
  lunch: {
    label: "중식",
    emoji: "☀️",
  },
  dinner: {
    label: "석식",
    emoji: "🌙",
  },
};

export function MealTypeStep() {
  const { selectedMealType, setSelectedMealType } = useMealDrawerStore();

  const handleSelect = (type: "breakfast" | "lunch" | "dinner") => {
    // setSelectedMealType now handles completing the step and advancing
    setSelectedMealType(type);
  };

  return (
    <motion.div {...stepMotion} className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-lg font-medium text-[var(--ink-black)]">
          어떤 식사인가요?
        </h3>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {mealTypeOptions.map((meal, index) => {
          const config = mealTypeConfig[meal.value as keyof typeof mealTypeConfig];
          const isSelected = selectedMealType === meal.value;

          return (
            <motion.button
              key={meal.value}
              type="button"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: index * 0.1, duration: 0.3 }}
              onClick={() => handleSelect(meal.value as "breakfast" | "lunch" | "dinner")}
              className={`relative flex flex-col items-center gap-2 py-5 px-4 rounded-[16px] transition-colors duration-200 ${
                isSelected
                  ? "bg-[var(--xmas-green)] text-white"
                  : "bg-[var(--whisper-cream)] text-[var(--granite)] hover:bg-[var(--soft-bone)]"
              }`}
            >
              <span className="text-2xl">{config.emoji}</span>
              <span className="text-sm font-medium">{config.label}</span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
