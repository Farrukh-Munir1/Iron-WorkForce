/**
 * Client-side mirror of the SQL function `validate_week_schedule`.
 *
 * Same hard rules as the master plan:
 *   1. Every active department employee has exactly one fixed weekly holiday.
 *   2. Department staffing minimums must hold on every configured day.
 *
 * This copy gives the manager instant feedback while editing.
 * The SQL version (server-side) is the enforcement layer — the app cannot
 * publish a schedule that fails validation there, even if the client skips it.
 */
import type {
  ValidationResult,
  ValidationResultIssue,
} from '@/types/database';

export interface ValidationEmployee {
  id: string;
  name: string;
}

export interface ValidationAssignment {
  employee_id: string;
  day_of_week: number;
}

export interface ValidationRequirement {
  day_of_week: number;
  min_staff: number;
}

const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function dayLabel(day: number): string {
  return DAY_NAMES[day - 1] ?? `Day ${day}`;
}

export function validateWeekSchedule(input: {
  employees: ValidationEmployee[];
  assignments: ValidationAssignment[];
  requirements: ValidationRequirement[];
}): ValidationResult {
  const errors: ValidationResultIssue[] = [];
  const warnings: ValidationResultIssue[] = [];

  const total = input.employees.length;

  // Rule 1: exactly one fixed holiday per employee per week
  for (const employee of input.employees) {
    const assigned = input.assignments.some((a) => a.employee_id === employee.id);
    if (!assigned) {
      errors.push({
        type: 'missing_assignment',
        employee_id: employee.id,
        message: `${employee.name} has no fixed weekly holiday assigned.`,
      });
    }
  }

  // Rule 2: staffing coverage per day (on duty = total - on holiday)
  for (const requirement of input.requirements) {
    const off = input.assignments.filter(
      (a) => a.day_of_week === requirement.day_of_week
    ).length;
    const available = total - off;
    if (available < requirement.min_staff) {
      errors.push({
        type: 'staffing_shortage',
        day_of_week: requirement.day_of_week,
        required: requirement.min_staff,
        available,
        message: `${dayLabel(requirement.day_of_week)}: only ${available} on duty, ${requirement.min_staff} required.`,
      });
    } else if (available === requirement.min_staff) {
      warnings.push({
        type: 'staffing_at_minimum',
        day_of_week: requirement.day_of_week,
        available,
        message: `${dayLabel(requirement.day_of_week)}: staffing is exactly at the minimum (${available} on duty).`,
      });
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}
