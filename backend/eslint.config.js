import js from "@eslint/js";
import globals from "globals";

import { serverConfig } from "../shared/server/eslint.mjs";
export default serverConfig(js, globals);
