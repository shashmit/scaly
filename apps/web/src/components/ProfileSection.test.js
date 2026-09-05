import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ProfileSection } from "./ProfileSection";

test("profile form keeps email read-only and edits disabled until authoritative data loads", () => {
  const html = renderToStaticMarkup(createElement(ProfileSection));
  expect(html).toMatch(/<fieldset[^>]*disabled/);
  expect(html).toMatch(/<input[^>]*id="profile-email"[^>]*readonly/);
  expect(html).not.toContain('type="file"');
  expect(html).not.toContain('<img');
  expect(html).toContain('for="profile-first-name"');
  expect(html).not.toContain('for="profile-photo"');
});
