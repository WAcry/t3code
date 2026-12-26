import { createFileRoute } from "@tanstack/react-router";

import { validatePullRequestsSearch } from "../components/pullRequest/pullRequestsSearch.logic";

export const Route = createFileRoute("/_chat/pull-requests")({
  validateSearch: validatePullRequestsSearch,
});
