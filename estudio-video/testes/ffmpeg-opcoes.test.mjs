import assert from "node:assert/strict";
import { test } from "node:test";
import { opcaoDoGrafo } from "../ffmpeg-opcoes.mjs";

// O `-filter_complex_script` saiu do ffmpeg; o `-/filter_complex` só existe do 7 em diante. O do Ubuntu 24.04 é o 6.1.
for (const [versao, opcao] of [
  ["ffmpeg version 6.1.1-3ubuntu5 Copyright (c)", "-filter_complex_script"],
  ["ffmpeg version n7.1 Copyright", "-/filter_complex"],
  ["ffmpeg version 9.1-full_build-www.gyan.dev Copyright", "-/filter_complex"],
  ["ffmpeg version N-118000-gabcdef Copyright", "-/filter_complex"],
]) test(versao, () => assert.equal(opcaoDoGrafo(versao), opcao));
