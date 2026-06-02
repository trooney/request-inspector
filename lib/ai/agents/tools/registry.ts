import { captureStats } from "./capture-stats";
import { curateFocusItems } from "./curate-focus-items";
import { inspectResource } from "./inspect-resource";
import { listResources } from "./list-resources";
import { publishFindings } from "./publish-findings";
import { runFinders } from "./run-finders";
import { searchCookies } from "./search-cookies";
import { searchRequests } from "./search-requests";

export const inspectorTools = {
  runFinders,
  curateFocusItems,
  listResources,
  publishFindings,
  inspectResource,
  searchRequests,
  searchCookies,
  captureStats,
};
