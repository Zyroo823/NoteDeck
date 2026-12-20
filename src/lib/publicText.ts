import DOMPurify from "dompurify";

export function publicText(value: string) {
  return DOMPurify.sanitize(value, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], RETURN_DOM_FRAGMENT: true }).textContent ?? "";
}
