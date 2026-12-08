import type { AssessmentMode } from "@/src/types/assessment";

export const mockTestPath = "/mock-test";

export function assessmentPath(setId: string, mode?: AssessmentMode) {
  const id = encodeURIComponent(setId);
  if (mode === "match") return `/sets/${id}/match`;
  if (mode === "mock") return `${mockTestPath}?setId=${id}`;
  return `/sets/${id}${mode === "test" ? "?mode=test" : ""}`;
}
