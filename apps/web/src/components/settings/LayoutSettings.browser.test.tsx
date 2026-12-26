import "~/index.css";

import { DEFAULT_LAYOUT_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { __setClientSettingsForTests, getClientSettings } from "../../hooks/useSettings";
import { LayoutSettings } from "./LayoutSettings";
import { SettingsScopeProvider } from "./SettingsScopeContext";

it("adds a pane and undoes it without resetting the other layout preferences", async () => {
  const previous = getClientSettings();
  using cleanup = new DisposableStack();
  cleanup.defer(() => __setClientSettingsForTests(previous));
  const layout = { ...DEFAULT_LAYOUT_SETTINGS, newTabPosition: "end" as const };
  __setClientSettingsForTests({ ...previous, layout, scrollingWorkspacesEnabled: false });
  await using screen = await render(
    <SettingsScopeProvider search={{}} onChange={() => {}}>
      <LayoutSettings />
    </SettingsScopeProvider>,
    { router: "/settings/layout" },
  );
  await screen.getByRole("button", { name: "Files", exact: true }).click();
  await expect.element(screen.getByRole("button", { name: "Files pane" })).toBeVisible();
  expect(getClientSettings().layout?.template.columns.at(-1)?.panes[0]?.kind).toBe("files");
  await screen.getByRole("button", { name: "Undo", exact: true }).click();
  expect(getClientSettings().layout).toEqual(layout);
});
