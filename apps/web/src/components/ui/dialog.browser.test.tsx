import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { requestConfirmDialog, resetConfirmDialogForTests } from "~/confirmDialog";
import { act, render } from "../../../test/render";
import { ConfirmDialogHost } from "../ConfirmDialogHost";

describe("dialog initial focus", () => {
  it.each([
    {
      label: "destructive opt-in",
      options: { variant: "destructive", initialFocus: "confirm" },
      focused: "Cancel",
      confirmed: false,
    },
    { label: "opt-in", options: { initialFocus: "confirm" }, focused: "Confirm", confirmed: true },
  ] as const)(
    "focuses $focused for a $label confirmation",
    async ({ options, focused, confirmed }) => {
      resetConfirmDialogForTests();
      await using _screen = await render(<ConfirmDialogHost />);
      let confirmation: Promise<boolean> | undefined;
      await act(() => {
        confirmation = requestConfirmDialog("Continue?", options);
      });

      await expect.element(page.getByRole("button", { name: focused, exact: true })).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      await expect(confirmation).resolves.toBe(confirmed);
    },
  );
});

it("hands the keyboard back to the newly focused pane after a confirmation", async () => {
  resetConfirmDialogForTests();
  await using screen = await render(
    <>
      <div data-layout-strip="">
        <button type="button">Close tab</button>
        <div data-layout-pane-focused="true">
          <div contentEditable role="textbox" aria-label="Message" />
        </div>
      </div>
      <ConfirmDialogHost />
    </>,
  );
  screen.getByRole("button", { name: "Close tab" }).element().focus();
  let confirmation: Promise<boolean> | undefined;
  await act(() => {
    confirmation = requestConfirmDialog("Close tab?");
  });
  await expect.element(page.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await expect(confirmation).resolves.toBe(false);
  await expect.element(screen.getByRole("textbox", { name: "Message" })).toHaveFocus();
});
