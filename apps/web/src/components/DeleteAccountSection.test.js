import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DeleteAccountSection } from "./DeleteAccountSection";
import { ProfileSection } from "./ProfileSection";

test("deletion has its own described card without a sign-out action", () => {
  const actions = renderToStaticMarkup(createElement(DeleteAccountSection));
  const profile = renderToStaticMarkup(createElement(ProfileSection));
  expect(actions).not.toMatch(/<button[^>]*>Sign out<\/button>/);
  expect(actions).toMatch(/<button[^>]*>Delete account<\/button>/);
  expect(actions).toContain('aria-describedby="settings-delete-description"');
  expect(profile).not.toContain(">Sign out<");
  expect(actions).not.toContain('id="delete-account-confirmation"');
});
