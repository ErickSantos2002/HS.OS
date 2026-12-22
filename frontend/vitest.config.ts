import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// O Node 25+ traz um `localStorage` próprio, vazio sem `--localstorage-file`, que
// passa por cima do do jsdom (48 testes falhavam no Node 26). A flag só existe
// a partir do 22.
const semStorageDoNode = Number(process.versions.node.split(".")[0]) >= 22
  ? ["--no-experimental-webstorage"] : [];

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    // Com a suíte inteira em paralelo, testes de tela que levam 2 s sozinhos
    // passavam dos 5 s padrão num PC de 8 GB e falhavam sem defeito.
    testTimeout: 20_000,
    poolOptions: { forks: { execArgv: semStorageDoNode } },
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
