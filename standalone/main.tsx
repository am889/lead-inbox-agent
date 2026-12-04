import { createRoot } from "react-dom/client";
import Page from "@/app/page";
import { setRunner } from "@/lib/runner";
import { claudeRunner } from "./claudeRunner";

setRunner(claudeRunner);
createRoot(document.getElementById("root")!).render(<Page />);
