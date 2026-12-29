import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { ErrorResponse } from "../../errors.js";

const BLOCKED_WORDS_PATH = resolve(process.cwd(), "config", "blocked-words.txt");
const COMMENT_START = "#";
const ANY_ENDING = "*";
const COMBINING_MARKS = /\p{M}/gu;
const NOT_LETTERS = /[^\p{L}]+/u;

function foldLetters(text: string): string {
  return text.normalize("NFKD").replace(COMBINING_MARKS, "").toLowerCase().replaceAll("ł", "l");
}

function readBlockedWords(): string[] {
  const lines = readFileSync(BLOCKED_WORDS_PATH, "utf8").split("\n");
  return lines.map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith(COMMENT_START));
}

const foldedWords = readBlockedWords().map(foldLetters);
const wholeWords = new Set(foldedWords.filter((word) => !word.endsWith(ANY_ENDING)));
const wordStarts = foldedWords.filter((word) => word.endsWith(ANY_ENDING)).map((word) => word.slice(0, -ANY_ENDING.length));

export function hasBlockedWord(text: string | null | undefined): boolean {
  if (!text) return false;
  return foldLetters(text)
    .split(NOT_LETTERS)
    .some((word) => wholeWords.has(word) || wordStarts.some((start) => word.startsWith(start)));
}

export function assertTextAllowed(...texts: (string | null | undefined)[]): void {
  if (texts.some(hasBlockedWord)) throw new ErrorResponse("TEXT_NOT_ALLOWED");
}
