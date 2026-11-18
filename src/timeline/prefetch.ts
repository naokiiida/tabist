// Imported first by main.ts, so storage starts reading (an IPC round trip
// plus deserializing every session) while Vue and the app are still loading
import { prefetchSessions } from "../storage/db";
import { perfMark } from "../utils/perf";

perfMark("storage-read-start");
prefetchSessions();
