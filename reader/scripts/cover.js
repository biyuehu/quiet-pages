function escapeHtml(str) {
	return String(str)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function formatDate(iso) {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	const pad = (n) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let historyLoaded = false;

async function loadHistory() {
	if (historyLoaded) return;
	const container = document.getElementById('history-timeline');
	if (!container) return;

	try {
		const res = await fetch('data/history.json');
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const data = await res.json();
		const commits = Array.isArray(data.commits) ? data.commits : [];
		historyLoaded = true;

		if (commits.length === 0) {
			container.innerHTML = '<p class="history-hint">暂无历史更新记录。</p>';
			return;
		}

		container.innerHTML = commits
			.map((c) => {
				const filesHtml = c.files
					.map(
						(f) =>
							`<a class="history-file" href="${encodeURIComponent(f.chapterId)}.html">
								<span>${escapeHtml(f.name)}</span>
								${f.added > 0 ? `<span class="history-add">+${f.added}</span>` : ''}
								${f.deleted > 0 ? `<span class="history-del">-${f.deleted}</span>` : ''}
							</a>`,
					)
					.join('');

				return `<article class="history-item">
					<div class="history-head">
						<span class="history-date">${escapeHtml(formatDate(c.date))}</span>
						<a class="history-commit" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">${escapeHtml(c.shortHash)}</a>
					</div>
					<p class="history-msg">${escapeHtml(c.message)}</p>
					<div class="history-files">${filesHtml}</div>
				</article>`;
			})
			.join('');
	} catch {
		container.innerHTML = '<p class="history-hint">加载更新记录失败。</p>';
	}
}

function initCover() {
	try {
		const saved = JSON.parse(localStorage.getItem('lost-poem-reader:v1') || '{}');
		if (saved.settings?.theme) {
			document.body.dataset.theme = saved.settings.theme;
		}
		const navEntry = performance.getEntriesByType?.('navigation')?.[0];
		const isBackForward = navEntry?.type === 'back_forward';
		const p = saved.progress;
		if (p?.chapterUrl && p.chapterId !== 'index') {
			if (p.isCover === false && !isBackForward) {
				location.replace(p.chapterUrl);
				return;
			}
			if (isBackForward && p.isCover === false) {
				p.isCover = true;
				localStorage.setItem('lost-poem-reader:v1', JSON.stringify(saved));
			}
			const btn = document.getElementById('btn-resume');
			if (btn) {
				btn.href = p.chapterUrl;
				btn.textContent = `继续阅读 · ${p.chapterId || ''}`;
				btn.classList.remove('hidden');
			}
		}
	} catch {
		// Ignore malformed storage
	}

	const tabs = document.querySelectorAll('.cover-tab');
	const tocPanel = document.getElementById('tab-toc');
	const historyPanel = document.getElementById('tab-history');

	tabs.forEach((tab) => {
		tab.addEventListener('click', () => {
			const target = tab.dataset.tab;
			tabs.forEach((t) => {
				const active = t === tab;
				t.classList.toggle('active', active);
				t.setAttribute('aria-selected', String(active));
			});
			tocPanel?.classList.toggle('hidden', target !== 'toc');
			historyPanel?.classList.toggle('hidden', target !== 'history');
			if (target === 'history') loadHistory();
		});
	});
}

initCover();
