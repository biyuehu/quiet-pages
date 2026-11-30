import { execFileSync } from "node:child_process";
import fs from "node:fs";

const length = 83;
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = {
	reset: useColor ? "\x1b[0m" : "",
	bold: useColor ? "\x1b[1m" : "",
	dim: useColor ? "\x1b[2m" : "",
	green: useColor ? "\x1b[32m" : "",
	red: useColor ? "\x1b[31m" : "",
	yellow: useColor ? "\x1b[33m" : "",
	cyan: useColor ? "\x1b[36m" : "",
	gray: useColor ? "\x1b[90m" : "",
};

function countChars(markdown) {
	if (!markdown) return 0;
	const plain = markdown
		.replace(/^\uFEFF/, "")
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/```[\s\S]*?```/g, (m) => m.replace(/```[^\n]*\n?|```/g, ""))
		.replace(/`([^`]*)`/g, "$1")
		.replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, "")
		.replace(/^\s{0,3}(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, "")
		.replace(/[*_~]+/g, "")
		.replace(/<[^>]+>/g, "");
	return plain.replace(/\s+/g, "").length;
}

function countLines(text) {
	if (!text) return 0;
	const normalized = text.replace(/\r\n/g, "\n");
	return normalized.endsWith("\n")
		? normalized.slice(0, -1).split("\n").length
		: normalized.split("\n").length;
}

function displayWidth(str) {
	let width = 0;
	for (const ch of str) {
		const cp = ch.codePointAt(0);
		if (
			(cp >= 0x1100 && cp <= 0x115f) ||
			(cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
			(cp >= 0xac00 && cp <= 0xd7a3) ||
			(cp >= 0xf900 && cp <= 0xfaff) ||
			(cp >= 0xfe10 && cp <= 0xfe6f) ||
			(cp >= 0xff00 && cp <= 0xff60) ||
			(cp >= 0xffe0 && cp <= 0xffe6) ||
			(cp >= 0x20000 && cp <= 0x2fffd)
		) {
			width += 2;
		} else {
			width += 1;
		}
	}
	return width;
}

function padEndVisual(str, targetWidth) {
	const diff = targetWidth - displayWidth(str);
	return diff > 0 ? str + " ".repeat(diff) : str;
}

function padStartVisual(str, targetWidth) {
	const diff = targetWidth - displayWidth(str);
	return diff > 0 ? " ".repeat(diff) + str : str;
}

function git(args) {
	return execFileSync("git", args, {
		encoding: "utf8",
		maxBuffer: 20 * 1024 * 1024,
	});
}

function readHeadFile(filePath) {
	try {
		return git(["show", `HEAD:${filePath}`]);
	} catch {
		return "";
	}
}

function getLineDiff(filePath, isUntracked, isDeleted) {
	if (isUntracked) {
		const text = fs.readFileSync(filePath, "utf8");
		return { added: countLines(text), deleted: 0 };
	}
	if (isDeleted) {
		const text = readHeadFile(filePath);
		return { added: 0, deleted: countLines(text) };
	}
	try {
		const out = git(["diff", "HEAD", "--numstat", "--", filePath]).trim();
		if (!out) return { added: 0, deleted: 0 };
		const [a, d] = out.split(/\s+/);
		return {
			added: Number.parseInt(a, 10) || 0,
			deleted: Number.parseInt(d, 10) || 0,
		};
	} catch {
		return { added: 0, deleted: 0 };
	}
}

function parseStatus() {
	// -z avoids octal escaping for Chinese filenames
	const raw = git(["status", "--porcelain=v1", "-z", "-uall", "--", "*.md"]);
	if (!raw) return [];

	const tokens = raw.split("\0").filter(Boolean);
	const items = [];

	for (let i = 0; i < tokens.length; i++) {
		const entry = tokens[i];
		const code = entry.slice(0, 2);
		const filePath = entry.slice(3);

		if (code.startsWith("R") || code.startsWith("C")) {
			const oldPath = tokens[++i] || filePath;
			items.push({ code, filePath, oldPath });
		} else {
			items.push({ code, filePath, oldPath: filePath });
		}
	}

	return items;
}

function formatSigned(n, unit = "") {
	if (n > 0) return `${c.green}+${n.toLocaleString("en-US")}${unit}${c.reset}`;
	if (n < 0) return `${c.red}${n.toLocaleString("en-US")}${unit}${c.reset}`;
	return `${c.dim}0${unit}${c.reset}`;
}

function renderBar(delta, maxAbs) {
	if (delta === 0 || maxAbs === 0) return `${c.dim}·${c.reset}`;
	const len = Math.max(
		1,
		Math.min(12, Math.round((Math.abs(delta) / maxAbs) * 12)),
	);
	return delta > 0
		? `${c.green}${"█".repeat(len)}${c.reset}`
		: `${c.red}${"█".repeat(len)}${c.reset}`;
}

function main() {
	const entries = parseStatus();

	console.log("");
	console.log(`${c.bold}${c.cyan}  Quiet Pages · Markdown 变动统计${c.reset}`);
	console.log(`${c.gray}  ${"─".repeat(length)}${c.reset}`);

	if (entries.length === 0) {
		console.log(`  ${c.dim}✨ 当前工作区没有 *.md 文件变动${c.reset}\n`);
		return;
	}

	const rows = entries.map(({ code, filePath, oldPath }) => {
		const isUntracked = code === "??";
		const isDeleted = code.includes("D");
		const isAdded = isUntracked || code.includes("A");
		const isRenamed = code.includes("R");

		let statusLabel = "修改";
		let statusColor = c.yellow;
		if (isAdded) {
			statusLabel = "新增";
			statusColor = c.green;
		} else if (isDeleted) {
			statusLabel = "删除";
			statusColor = c.red;
		} else if (isRenamed) {
			statusLabel = "重命名";
			statusColor = c.cyan;
		}

		const oldContent = isAdded ? "" : readHeadFile(oldPath);
		const newContent = isDeleted ? "" : fs.readFileSync(filePath, "utf8");

		const oldChars = countChars(oldContent);
		const newChars = countChars(newContent);
		const charDelta = newChars - oldChars;
		const { added, deleted } = getLineDiff(filePath, isUntracked, isDeleted);

		const displayPath = isRenamed ? `${oldPath} → ${filePath}` : filePath;

		return {
			statusLabel,
			statusColor,
			displayPath,
			oldChars,
			newChars,
			charDelta,
			added,
			deleted,
		};
	});

	const maxPathW = Math.min(
		44,
		Math.max(12, ...rows.map((r) => displayWidth(r.displayPath))),
	);
	const maxAbsDelta = Math.max(1, ...rows.map((r) => Math.abs(r.charDelta)));

	console.log(
		`  ${c.dim}${padEndVisual("状态", 6)}  ${padEndVisual("文件", maxPathW)}  ${padStartVisual("字数变化", 10)}  ${padStartVisual("当前字数", 10)}  ${padStartVisual("行变动", 12)}  分布${c.reset}`,
	);
	console.log(`${c.gray}  ${"─".repeat(length)}${c.reset}`);

	let totalDelta = 0;
	let totalChars = 0;
	let totalAdded = 0;
	let totalDeleted = 0;

	for (const r of rows) {
		totalDelta += r.charDelta;
		totalChars += r.newChars;
		totalAdded += r.added;
		totalDeleted += r.deleted;

		const statusStr = `${r.statusColor}${padEndVisual(r.statusLabel, 6)}${c.reset}`;
		const pathStr = padEndVisual(
			displayWidth(r.displayPath) > maxPathW
				? `…${r.displayPath.slice(-(maxPathW - 2))}`
				: r.displayPath,
			maxPathW,
		);
		const deltaPlain =
			r.charDelta > 0
				? `+${r.charDelta.toLocaleString("en-US")}`
				: r.charDelta.toLocaleString("en-US");
		const deltaPad = " ".repeat(Math.max(0, 10 - deltaPlain.length));
		const deltaStr = `${deltaPad}${formatSigned(r.charDelta)}`;

		const curStr = padStartVisual(r.newChars.toLocaleString("en-US"), 10);
		const linePlain = `+${r.added} -${r.deleted}`;
		const linePad = " ".repeat(Math.max(0, 12 - linePlain.length));
		const lineStr = `${linePad}${c.green}+${r.added}${c.reset} ${c.red}-${r.deleted}${c.reset}`;
		const bar = renderBar(r.charDelta, maxAbsDelta);

		console.log(
			`  ${statusStr}  ${pathStr}  ${deltaStr}  ${curStr}  ${lineStr}  ${bar}`,
		);
	}

	console.log(`${c.gray}  ${"─".repeat(length)}${c.reset}`);
	console.log(
		`  ${c.bold}合计${c.reset} ${rows.length} 个文件  |  字数净变动 ${formatSigned(totalDelta, " 字")}  |  行 ${c.green}+${totalAdded}${c.reset} ${c.red}-${totalDeleted}${c.reset}  |  当前共 ${c.bold}${totalChars.toLocaleString("en-US")}${c.reset} 字\n`,
	);
}

main();
