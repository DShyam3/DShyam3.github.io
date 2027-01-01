import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { installFrameGuard } from "./lib/frame-guard";
import { installStaleChunkReload } from "./lib/stale-chunk-reload";
import { installVisitCounterRule } from "./lib/visit-counter";
import { registerServiceWorker } from "./lib/service-worker";
import "./theme/fonts";
import "./index.css";
import "./theme/surfaces.css";
import "./theme/responsive.css";
import "./theme/cards.css";
import "./theme/motion.css";
import "./theme/charts.css";

installFrameGuard();
installVisitCounterRule();
installStaleChunkReload();
registerServiceWorker();

createRoot(document.getElementById("root")!).render(<App />);
