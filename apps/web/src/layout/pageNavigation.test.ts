import { describe, expect, it } from "vite-plus/test";

import { workflowsSearchFromUrl } from "../components/workflows/workflowsSearch.logic";
import { layoutRoutePage, parseLayoutPageLocation } from "./pageNavigation";
import { WORKSPACE_TAB_PAGE_KINDS } from "./pageRoutes";

describe("layoutRoutePage", () => {
  it("shows every pull requests URL as the layout's page tab", () => {
    for (const href of ["/pull-requests?state=open", "/pull-requests?pane=1&state=open"]) {
      expect(layoutRoutePage({ pathname: "/pull-requests", href })).toEqual({
        kind: "pull-requests",
        href,
      });
    }
  });

  it("opens each page tab from the href it links to", () => {
    for (const kind of WORKSPACE_TAB_PAGE_KINDS) {
      const { pathname, href } = parseLayoutPageLocation({ kind });
      expect(layoutRoutePage({ pathname, href })).toEqual({ kind, href });
    }
  });

  it("keeps a workflow's transcript tabs and definition scope while dropping legacy page pane flags", () => {
    const tabs = [{ thread: "child", env: "remote" }, { thread: "sibling" }];
    const pane = encodeURIComponent(JSON.stringify(tabs));
    const workflow = parseLayoutPageLocation({
      kind: "workflows",
      href: `/workflows?pane=${pane}&tab=0&definitions=all&file=deploy.ts`,
    });
    expect(workflowsSearchFromUrl(workflow.search)).toMatchObject({
      pane: tabs,
      tab: 0,
      definitions: "all",
      file: "deploy.ts",
    });
    for (const kind of ["issues", "pull-requests"] as const) {
      const location = parseLayoutPageLocation({ kind, href: `/${kind}?pane=1&q=review` });
      expect(location.search).toEqual({ q: "review" });
    }
  });

  it("leaves Settings and Usage to their modals", () => {
    for (const pathname of ["/settings/general", "/usage"]) {
      expect(layoutRoutePage({ pathname, href: pathname })).toBeNull();
    }
  });
});
