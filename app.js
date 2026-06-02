const FAMILY_COLORS = {
  blue: '#2f6fa3',
  green: '#3f8b4d',
  red: '#b33129',
  pink: '#d9579b',
  purple: '#742cc7',
  yellow: '#e7b936',
  orange: '#ef7d2d',
  brown: '#ad6328',
  gray: '#77808a',
  black: '#07141c',
  white: '#f4f6f8',
  common: '#4f6f68',
  neutral: '#8d8176',
  emotion: '#9a4f6d',
  'blue-purple': '#5651b7',
  'green-gray': '#6f8972',
  'green-yellow': '#8fab45',
  'red-orange': '#d6532a',
  'pink-red': '#ce465f',
  'purple-red': '#973070',
  'pink-orange': '#e77758',
  'yellow-brown': '#b98935',
  'yellow-orange': '#e99b2c',
  'brown-orange': '#bd6b2b',
  'red-brown': '#9f4c35',
  'brown-gray': '#82736a',
  'gray-white': '#b8bdbe',
  'blue-gray': '#6c8499',
  'blue-black': '#10293e',
  'gray-black': '#34383c',
  'yellow-white': '#e5d79a'
};

const state = {
  data: null,
  nodes: [],
  edges: [],
  nodeById: new Map(),
  selectedId: null,
  view: 'families',
  query: '',
  emotionFilter: false,
  categoryFilters: {
    families: true,
    bridges: true,
    aliases: true,
    synonyms: true
  },
  layout: new Map(),
  dragId: null,
  dragOffset: { x: 0, y: 0 },
  infoCollapsed: false,
  scale: 1,
  pan: { x: 0, y: 0 }
};

const els = {
  search: document.querySelector('#searchInput'),
  clear: document.querySelector('#clearButton'),
  emotionFilter: document.querySelector('#emotionFilterToggle'),
  categoryButtons: document.querySelectorAll('.category-button'),
  context: document.querySelector('#contextPanel'),
  tabs: document.querySelectorAll('.tab'),
  list: document.querySelector('#listPanel'),
  title: document.querySelector('#detailTitle'),
  stats: document.querySelector('#stats'),
  swatch: document.querySelector('#selectedSwatch'),
  content: document.querySelector('#selectedContent'),
  canvas: document.querySelector('#graphCanvas'),
  resizeHandle: document.querySelector('#resizeHandle'),
  contentGrid: document.querySelector('.content-grid'),
  detailToggle: document.querySelector('#detailToggleButton'),
  fit: document.querySelector('#fitButton'),
  copy: document.querySelector('#copyButton')
};

const ctx = els.canvas.getContext('2d');

async function init() {
  try {
    const response = await fetch('data/color-synonyms.json');
    if (!response.ok) throw new Error(`Dataset request failed: ${response.status}`);
    state.data = await response.json();
    state.nodes = state.data.graph.nodes;
    state.edges = state.data.graph.edges;
    state.nodeById = new Map(state.nodes.map(node => [node.id, node]));
    state.selectedId = 'family-red';
    buildLayout();
    bindEvents();
    render();
  } catch (error) {
    els.title.textContent = 'Dataset could not load';
    els.content.innerHTML = `<p class="meta">${escapeHtml(error.message)}. Run a local web server from this folder so the browser can fetch the JSON file.</p>`;
  }
}

function bindEvents() {
  els.search.addEventListener('input', event => {
    state.query = event.target.value.trim().toLowerCase();
    render();
  });

  els.clear.addEventListener('click', () => {
    state.query = '';
    els.search.value = '';
    render();
  });

  els.emotionFilter?.addEventListener('change', event => {
    state.emotionFilter = event.target.checked;
    if (state.emotionFilter && !emotionVisibleNodeIds().has(state.selectedId)) {
      state.selectedId = 'emotion-joy';
    }
    render();
  });

  els.categoryButtons.forEach(button => {
    button.addEventListener('click', () => {
      const key = button.dataset.categoryFilter;
      state.categoryFilters[key] = !state.categoryFilters[key];
      renderCategoryButtons();
      if (!nodePassesCategoryFilter(state.nodeById.get(state.selectedId))) {
        state.selectedId = firstFilteredNodeId() || state.selectedId;
      }
      render();
    });
  });

  els.tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      state.view = tab.dataset.view;
      els.tabs.forEach(item => item.classList.toggle('is-active', item === tab));
      renderList();
    });
  });

  els.fit.addEventListener('click', () => {
    buildLayout();
    drawGraph();
  });

  els.detailToggle?.addEventListener('click', () => {
    setInfoCollapsed(!state.infoCollapsed);
  });

  bindPanelResize();

  els.copy.addEventListener('click', async () => {
    const node = state.nodeById.get(state.selectedId);
    if (!node || !navigator.clipboard) return;
    await navigator.clipboard.writeText(node.label);
  });

  els.canvas.addEventListener('pointerdown', event => {
    const point = canvasPoint(event);
    const hit = hitTest(point.x, point.y);
    if (!hit) return;
    state.selectedId = hit.id;
    state.dragId = hit.id;
    const pos = state.layout.get(hit.id);
    state.dragOffset = { x: point.x - pos.x, y: point.y - pos.y };
    els.canvas.setPointerCapture(event.pointerId);
    render();
  });

  els.canvas.addEventListener('pointermove', event => {
    if (!state.dragId) return;
    const point = canvasPoint(event);
    state.layout.set(state.dragId, {
      ...state.layout.get(state.dragId),
      x: point.x - state.dragOffset.x,
      y: point.y - state.dragOffset.y
    });
    drawGraph();
  });

  els.canvas.addEventListener('pointerup', event => {
    state.dragId = null;
    els.canvas.releasePointerCapture(event.pointerId);
  });

  window.addEventListener('resize', () => {
    buildLayout();
    drawGraph();
  });
}

function bindPanelResize() {
  if (!els.resizeHandle) return;
  let startX = 0;
  let startWidth = 0;

  const resize = event => {
    const delta = startX - event.clientX;
    const maxWidth = Math.min(940, Math.max(420, window.innerWidth * 0.68));
    const nextWidth = clamp(startWidth + delta, 220, maxWidth);
    document.documentElement.style.setProperty('--info-width', `${nextWidth}px`);
    buildLayout();
    drawGraph();
  };

  const stop = () => {
    els.resizeHandle.classList.remove('is-dragging');
    window.removeEventListener('pointermove', resize);
    window.removeEventListener('pointerup', stop);
  };

  els.resizeHandle.addEventListener('pointerdown', event => {
    if (state.infoCollapsed) return;
    const detail = document.querySelector('.node-detail');
    startX = event.clientX;
    startWidth = detail?.getBoundingClientRect().width || 360;
    els.resizeHandle.classList.add('is-dragging');
    els.resizeHandle.setPointerCapture?.(event.pointerId);
    window.addEventListener('pointermove', resize);
    window.addEventListener('pointerup', stop);
  });

  els.resizeHandle.addEventListener('dblclick', () => {
    document.documentElement.style.setProperty('--info-width', '360px');
    buildLayout();
    drawGraph();
  });
}

function setInfoCollapsed(collapsed) {
  state.infoCollapsed = collapsed;
  els.contentGrid?.classList.toggle('is-info-collapsed', collapsed);
  if (els.detailToggle) {
    els.detailToggle.setAttribute('aria-pressed', String(collapsed));
    els.detailToggle.setAttribute('aria-label', collapsed ? 'Show information panel' : 'Hide information panel');
    els.detailToggle.setAttribute('title', collapsed ? 'Show information panel' : 'Hide information panel');
  }
  requestAnimationFrame(() => {
    buildLayout();
    drawGraph();
  });
}

function buildLayout() {
  const width = els.canvas.clientWidth || 900;
  const height = els.canvas.clientHeight || 560;
  state.layout.clear();
  const centerX = width / 2;
  const centerY = height / 2;
  const selected = state.nodeById.get(state.selectedId);
  const firstRing = Math.max(150, Math.min(width, height) * 0.29);
  const secondRing = Math.max(270, Math.min(width, height) * 0.49);

  if (!selected) return;

  state.layout.set(selected.id, {
    x: centerX,
    y: centerY,
    radius: nodeRadius(selected, true),
    ring: 0
  });

  const direct = directNeighborGroups(selected.id);
  const used = new Set([selected.id]);

  placeArc(direct.outgoing, centerX, centerY, firstRing, -70, 70, used, 1);
  placeArc(direct.incoming, centerX, centerY, firstRing, 110, 250, used, 1);
  placeArc(direct.both, centerX, centerY, firstRing, 250, 290, used, 1);

  const second = secondRingNodes(selected.id, used);
  placeSecondRing(second, centerX, centerY, secondRing, used);
}

function directNeighborGroups(selectedId) {
  const outgoingIds = new Set(outgoing(selectedId).map(edge => edge.target));
  const incomingIds = new Set(incoming(selectedId).map(edge => edge.source));
  const both = [...outgoingIds].filter(id => incomingIds.has(id)).map(id => state.nodeById.get(id)).filter(Boolean);
  const bothIds = new Set(both.map(node => node.id));

  return {
    outgoing: [...outgoingIds].filter(id => !bothIds.has(id)).map(id => state.nodeById.get(id)).filter(Boolean).sort(sortNodesForLayout),
    incoming: [...incomingIds].filter(id => !bothIds.has(id)).map(id => state.nodeById.get(id)).filter(Boolean).sort(sortNodesForLayout),
    both: both.sort(sortNodesForLayout)
  };
}

function placeArc(nodes, centerX, centerY, radius, startDeg, endDeg, used, ring) {
  if (!nodes.length) return;
  const span = endDeg - startDeg;
  nodes.forEach((node, index) => {
    if (used.has(node.id)) return;
    const ratio = nodes.length === 1 ? 0.5 : index / (nodes.length - 1);
    const angle = degToRad(startDeg + span * ratio);
    state.layout.set(node.id, {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
      radius: nodeRadius(node),
      ring
    });
    used.add(node.id);
  });
}

function secondRingNodes(selectedId, used) {
  const second = new Map();
  [...used].forEach(parentId => {
    if (parentId === selectedId) return;
    [...outgoing(parentId), ...incoming(parentId)].forEach(edge => {
      const otherId = edge.source === parentId ? edge.target : edge.source;
      if (used.has(otherId) || otherId === selectedId || second.has(otherId)) return;
      const node = state.nodeById.get(otherId);
      if (!node) return;
      const parentPos = state.layout.get(parentId);
      const parentAngle = parentPos ? Math.atan2(parentPos.y - (els.canvas.clientHeight || 560) / 2, parentPos.x - (els.canvas.clientWidth || 900) / 2) : 0;
      second.set(otherId, { node, parentAngle });
    });
  });
  return [...second.values()].sort((a, b) => a.parentAngle - b.parentAngle || sortNodesForLayout(a.node, b.node));
}

function placeSecondRing(items, centerX, centerY, radius, used) {
  if (!items.length) return;
  const minGap = degToRad(12);
  items.forEach((item, index) => {
    const baseAngle = item.parentAngle;
    const offset = (index % 5 - 2) * minGap + Math.floor(index / 5) * degToRad(4);
    const angle = baseAngle + offset;
    const node = item.node;
    if (used.has(node.id)) return;
    state.layout.set(node.id, {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
      radius: nodeRadius(node),
      ring: 2
    });
    used.add(node.id);
  });
}

function sortNodesForLayout(a, b) {
  const rank = { family: 0, subfamily: 1, shade: 2, alias: 3, synonym: 4, emotion_word: 5, common_word: 6, neutral_word: 7 };
  return (rank[a.type] ?? 9) - (rank[b.type] ?? 9) || a.label.localeCompare(b.label);
}

function nodeRadius(node, selected = false) {
  if (selected) return 34;
  if (node.type === 'family') return 32;
  if (node.type === 'subfamily') return 24;
  if (node.type === 'shade') return 18;
  if (node.type === 'alias') return 20;
  if (node.type === 'emotion_word') return 18;
  if (node.type === 'synonym') return 15;
  return 14;
}

function degToRad(value) {
  return (value * Math.PI) / 180;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function render() {
  renderCategoryButtons();
  renderStats();
  renderContextPanel();
  renderList();
  buildLayout();
  renderDetail();
  drawGraph();
}

function renderContextPanel() {
  if (!els.context) return;

  if (!state.query) {
    els.context.innerHTML = `
      <div class="context-heading">Input context layer</div>
      <p class="context-copy">Type a feeling, phrase, everyday word, or color. The translator will explain the path into color before offering evocative names.</p>
    `;
    return;
  }

  const analysis = analyzeInputContext(state.query);
  const translation = resolveTranslation(state.query, analysis);
  els.context.innerHTML = `
    <div class="context-heading">Input context layer</div>
    <div class="context-state ${escapeHtml(analysis.stateId)}">
      <strong>${escapeHtml(analysis.label)}</strong>
      <span>${escapeHtml(analysis.confidence)} confidence</span>
    </div>
    <div class="chip-list">
      ${analysis.signals.map(signal => `<span class="chip">${escapeHtml(signal)}</span>`).join('')}
    </div>
    ${analysis.senses.length ? `
      <div class="context-routes">
        ${analysis.senses.map(sense => `
          <div class="context-route">
            <strong>${escapeHtml(sense.shape)}</strong>
            <span>${escapeHtml(sense.route)}</span>
          </div>
        `).join('')}
      </div>
    ` : ''}
    <div class="context-routes">
      ${analysis.routes.length ? analysis.routes.map(route => `
        <div class="context-route">
          <strong>${escapeHtml(route.title)}</strong>
          <span>${escapeHtml(route.detail)}</span>
        </div>
      `).join('') : '<p class="meta">No evidence-backed route yet. Keep this neutral until context or citation supports a path.</p>'}
    </div>
    ${renderTranslationResult(translation)}
  `;
}

function renderTranslationResult(result) {
  const primaryPath = result.paths[0];
  return `
    <div class="translation-panel">
      <div class="context-heading">Translation path</div>
      ${primaryPath ? renderTranslationPath(primaryPath) : `<p class="meta">${escapeHtml(result.unresolvedReason || 'No color landing found.')}</p>`}
      ${result.emotionalRead ? renderEmotionalRead(result.emotionalRead) : ''}
      ${result.emotionalBlend ? renderEmotionalBlend(result.emotionalBlend) : ''}
      ${result.themeRead ? renderThemeRead(result.themeRead) : ''}
      ${result.humanBridges?.length ? renderHumanBridges(result.humanBridges) : ''}
      ${result.logicChecks ? renderLogicChecks(result.logicChecks) : ''}
      <div class="translation-section">
        <div class="context-heading">Color landing</div>
        ${result.primaryLanding ? renderLanding(result.primaryLanding, result.confidence) : `<p class="meta">${escapeHtml(result.unresolvedReason || 'Neutral unresolved input.')}</p>`}
      </div>
      ${result.evocativeSuggestions.length ? `
        <div class="translation-section">
          <div class="context-heading">Evocative outputs</div>
          <div class="evocative-grid">
            ${result.evocativeSuggestions.map(renderEvocativeGroup).join('')}
          </div>
        </div>
      ` : ''}
      ${result.alternativeLandings.length ? `
        <div class="translation-section">
          <div class="context-heading">Alternative paths</div>
          <div class="context-routes">
            ${result.alternativeLandings.map(path => renderTranslationPath(path)).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderThemeRead(read) {
  return `
    <div class="translation-section">
      <div class="context-heading">Theme read</div>
      <div class="theme-read">
        <strong>${escapeHtml(read.theme)}</strong>
        <span>${escapeHtml(read.route)}</span>
        <p>${escapeHtml(read.emotionalClimate)}</p>
        <small>${escapeHtml(read.boundary)}</small>
      </div>
    </div>
  `;
}

function renderHumanBridges(bridges) {
  return `
    <div class="translation-section">
      <div class="context-heading">Human bridges</div>
      <div class="human-bridge-grid">
        ${bridges.map(bridge => `
          <div class="human-bridge-card">
            <div>
              <strong>${escapeHtml(bridge.label)}</strong>
              <span>${escapeHtml(bridge.strength)} connection</span>
            </div>
            <dl>
              <dt>Myth</dt>
              <dd>${escapeHtml(bridge.myth)}</dd>
              <dt>History</dt>
              <dd>${escapeHtml(bridge.history)}</dd>
              <dt>Science</dt>
              <dd>${escapeHtml(bridge.science)}</dd>
              <dt>Arts</dt>
              <dd>${escapeHtml(bridge.arts)}</dd>
            </dl>
            <p>${escapeHtml(bridge.emotionalLogic)}</p>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderLogicChecks(checks) {
  return `
    <div class="translation-section">
      <div class="context-heading">Logic + feeling checks</div>
      <div class="logic-checks">
        ${checks.items.map(item => `
          <div class="logic-check">
            <strong>${escapeHtml(item.label)}</strong>
            <span>${escapeHtml(item.value)}</span>
          </div>
        `).join('')}
      </div>
      <p class="meta">${escapeHtml(checks.boundary)}</p>
    </div>
  `;
}

function renderEmotionalRead(read) {
  return `
    <div class="translation-section">
      <div class="context-heading">Emotional read</div>
      <div class="emotion-read">
        <div>
          <strong>${escapeHtml(read.label)}</strong>
          <span>${escapeHtml(read.tone)} tone · ${escapeHtml(read.confidence)} confidence</span>
        </div>
        <p>${escapeHtml(read.definition)}</p>
        <p>${escapeHtml(read.evidence)}</p>
      </div>
    </div>
  `;
}

function renderEmotionalBlend(blend) {
  return `
    <div class="translation-section">
      <div class="context-heading">Emotional blend</div>
      <div class="emotion-blend">
        <div class="blend-components">
          ${blend.components.map(component => `
            <span class="blend-chip">
              <strong>${escapeHtml(component.label)}</strong>
              <span>${escapeHtml(component.tone)} · ${escapeHtml(component.family)}</span>
            </span>
          `).join('')}
        </div>
        <div class="blend-palette">
          ${blend.palette.map(item => `
            <button class="blend-swatch" type="button" onclick="selectNode('${item.nodeId}')" title="${escapeHtml(item.label)}">
              <span style="background:${familyColor(item.family)}"></span>
              <strong>${escapeHtml(item.label)}</strong>
              <small>${escapeHtml(item.family)}</small>
            </button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderTranslationPath(path) {
  return `
    <div class="translation-path">
      <strong>${path.nodes.map(escapeHtml).join(' -> ')}</strong>
      <span>${escapeHtml(path.confidence)} confidence · ${escapeHtml(path.edgeTypes.join(', ') || 'direct match')}</span>
      ${path.evidence.length ? `<span>${escapeHtml(path.evidence.join(' | '))}</span>` : ''}
    </div>
  `;
}

function renderLanding(landing, confidence) {
  const target = landing.node;
  const family = landing.family;
  return `
    <button class="landing-card" type="button" onclick="selectNode('${target.id}')">
      <span class="dot" style="background:${familyColor(family)}"></span>
      <span>
        <strong>${escapeHtml(target.label)}</strong>
        <span>${escapeHtml(landing.kind)} · ${escapeHtml(family)} · ${escapeHtml(confidence)} confidence</span>
      </span>
    </button>
  `;
}

function renderEvocativeGroup(group) {
  return `
    <div class="evocative-group">
      <strong>${escapeHtml(group.label)}</strong>
      <span>${escapeHtml(group.intensity || 'editorial')}</span>
      <p>${group.names.map(escapeHtml).join(', ')}</p>
    </div>
  `;
}

function renderStats() {
  const counts = {
    Families: state.nodes.filter(node => node.type === 'family').length,
    Bridges: state.nodes.filter(node => node.type === 'subfamily').length,
    Shades: state.nodes.filter(node => node.type === 'shade').length,
    Aliases: state.nodes.filter(node => node.type === 'alias').length,
    Synonyms: state.nodes.filter(node => node.type === 'synonym').length,
    Emotions: state.nodes.filter(node => node.type === 'emotion_word').length,
    Common: state.nodes.filter(node => node.type === 'common_word').length,
    Edges: state.edges.length,
    Neutral: neutralTerms().length
  };

  els.stats.innerHTML = Object.entries(counts)
    .map(([label, value]) => `<div class="stat"><strong>${value}</strong><span>${label}</span></div>`)
    .join('');
}

function renderCategoryButtons() {
  els.categoryButtons.forEach(button => {
    const key = button.dataset.categoryFilter;
    const active = !!state.categoryFilters[key];
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function renderList() {
  if (state.query) {
    renderSearchResults();
    return;
  }

  const type = state.view === 'families' ? 'family' : state.view === 'bridges' ? ['subfamily', 'shade'] : state.view === 'aliases' ? 'alias' : state.view === 'synonyms' ? 'synonym' : state.view === 'emotions' ? 'emotion_word' : 'common_word';
  const items = state.nodes
    .filter(node => Array.isArray(type) ? type.includes(node.type) : node.type === type)
    .filter(node => !state.emotionFilter || emotionVisibleNodeIds().has(node.id))
    .filter(node => nodePassesCategoryFilter(node))
    .sort((a, b) => a.label.localeCompare(b.label));

  els.list.innerHTML = items.length ? items.map(node => renderNodeListItem(node)).join('') : '<p class="meta">No items in this filter.</p>';

  els.list.querySelectorAll('.list-item').forEach(button => {
    if (!button.dataset.nodeId) return;
    button.addEventListener('click', () => {
      state.selectedId = button.dataset.nodeId;
      render();
    });
  });
}

function renderSearchResults() {
  const results = graphAwareSearch(state.query);
  const blocks = state.emotionFilter
    ? [
        ['Emotion paths', results.emotions.filter(emotionPathPassesCategoryFilter).map(item => renderEmotionPathListItem(item))],
        ['Exact emotion matches', results.exact.filter(node => emotionVisibleNodeIds().has(node.id) && nodePassesCategoryFilter(node)).map(node => renderNodeListItem(node))],
        ['Connected emotion colors', results.connected.filter(item => emotionVisibleNodeIds().has(item.node.id) && nodePassesCategoryFilter(item.node)).map(item => renderNodeListItem(item.node, item.reason))]
      ].filter(([, items]) => items.length)
    : [
        ['Exact matches', results.exact.filter(nodePassesCategoryFilter).map(node => renderNodeListItem(node))],
        ['Emotion paths', results.emotions.filter(emotionPathPassesCategoryFilter).map(item => renderEmotionPathListItem(item))],
        ['Connected matches', results.connected.filter(item => nodePassesCategoryFilter(item.node)).map(item => renderNodeListItem(item.node, item.reason))],
        ['Neutral connections', results.bridges.map(item => renderBridgeListItem(item))],
        ['Neutral words', results.neutral.map(item => renderNeutralListItem(item))]
      ].filter(([, items]) => items.length);

  if (!blocks.length) {
    els.list.innerHTML = `<p class="meta">${state.emotionFilter ? 'No emotion-path matches in this filter.' : 'No graph or neutral matches.'}</p>`;
    return;
  }

  els.list.innerHTML = blocks.map(([title, items]) => `
    <div class="result-group">
      <div class="result-group-title">${escapeHtml(title)}</div>
      ${items.join('')}
    </div>
  `).join('');

  els.list.querySelectorAll('.list-item[data-node-id]').forEach(button => {
    button.addEventListener('click', () => {
      state.selectedId = button.dataset.nodeId;
      render();
    });
  });
}

function renderNodeListItem(node, reason = '') {
  const family = nodeColorKey(node);
  const typeInfo = nodeTypeInfo(node.type);
  return `
    <button class="list-item ${node.id === state.selectedId ? 'is-active' : ''}" type="button" data-node-id="${node.id}">
      <span class="dot" style="background:${familyColor(family)}"></span>
      <span>
        <span class="item-title">${escapeHtml(node.label)}</span>
        <span class="item-subtitle">${escapeHtml(typeInfo.label)}${family ? ` · ${escapeHtml(family)}` : ''}${reason ? ` · ${escapeHtml(reason)}` : ''}</span>
      </span>
      <span class="pill">${outgoing(node.id).length + incoming(node.id).length}</span>
    </button>
  `;
}

function renderNeutralListItem(item) {
  return `
    <div class="list-item is-neutral">
      <span class="dot" style="background:${familyColor('common')}"></span>
      <span>
        <span class="item-title">${escapeHtml(item.term)}</span>
        <span class="item-subtitle">neutral · ${escapeHtml(item.reason)}</span>
      </span>
      <span class="pill">0</span>
    </div>
  `;
}

function renderBridgeListItem(item) {
  const target = state.nodeById.get(item.targetNodeId);
  const neutralNode = state.nodeById.get(item.neutralNodeId);
  const title = `${item.neutralTerm} -> ${item.synonym} -> ${target?.label || item.targetNodeId}`;
  return `
    <button class="list-item" type="button" data-node-id="${item.neutralNodeId}">
      <span class="dot" style="background:${familyColor(target?.family || target?.id?.replace('family-', '') || 'common')}"></span>
      <span>
        <span class="item-title">${escapeHtml(title)}</span>
        <span class="item-subtitle">cited bridge · ${escapeHtml(item.evidence)}</span>
      </span>
      <span class="pill">${outgoing(neutralNode?.id || '').length}</span>
    </button>
  `;
}

function renderEmotionPathListItem(item) {
  const source = state.nodeById.get(item.sourceNodeId);
  const landing = item.path?.landing?.node;
  const family = item.path?.landing?.family || nodeColorKey(landing);
  const title = `${source?.label || item.sourceNodeId} -> ${landing?.label || 'color landing'}`;
  return `
    <button class="list-item" type="button" data-node-id="${source?.id || item.sourceNodeId}">
      <span class="dot" style="background:${familyColor(family)}"></span>
      <span>
        <span class="item-title">${escapeHtml(title)}</span>
        <span class="item-subtitle">emotion path · ${escapeHtml(item.evidence || item.path?.evidence?.[0] || 'contextual emotional color association')}</span>
      </span>
      <span class="pill">${escapeHtml(item.path?.confidence || 'medium')}</span>
    </button>
  `;
}

function graphAwareSearch(query) {
  const normalized = query.toLowerCase();
  const exact = [];
  const connectedById = new Map();
  const matchingNodes = state.nodes.filter(node => searchText(node).includes(normalized));

  matchingNodes.forEach(node => {
    if (node.label.toLowerCase() === normalized || node.id.toLowerCase().includes(normalized)) exact.push(node);
    [...outgoing(node.id), ...incoming(node.id)].forEach(edge => {
      const otherId = edge.source === node.id ? edge.target : edge.source;
      const other = state.nodeById.get(otherId);
      if (!other || other.id === node.id) return;
      if (!connectedById.has(other.id)) connectedById.set(other.id, { node: other, reason: edge.type });
    });
  });

  state.nodes.forEach(node => {
    if (!searchText(node).includes(normalized)) return;
    if (!exact.some(item => item.id === node.id) && !connectedById.has(node.id)) {
      connectedById.set(node.id, { node, reason: 'text match' });
    }
  });

  const neutral = neutralTerms()
    .filter(item => `${item.term} ${item.reason}`.toLowerCase().includes(normalized))
    .sort((a, b) => a.term.localeCompare(b.term))
    .slice(0, 80);

  const bridges = neutralConnectionResults(normalized);
  const emotions = emotionRouteResults(normalized);

  return {
    exact: uniqueNodes(exact).sort((a, b) => a.label.localeCompare(b.label)).slice(0, 40),
    connected: [...connectedById.values()].sort((a, b) => a.node.label.localeCompare(b.node.label)).slice(0, 80),
    emotions,
    bridges,
    neutral
  };
}

function analyzeInputContext(query) {
  const normalized = query.toLowerCase().trim();
  const terms = uniqueStrings([normalized, ...tokenizeInput(normalized)]);
  const routes = [];
  const signals = [];
  const directNodes = [];
  const commonNodes = [];
  const emotionNodes = emotionCueNodes(normalized);
  const neutralNodes = [];
  const neutralItems = [];
  const bridgeItems = [];

  terms.forEach(term => {
    const exactNodes = state.nodes.filter(node => node.label.toLowerCase() === term);
    exactNodes.forEach(node => {
      if (['family', 'alias', 'synonym'].includes(node.type)) directNodes.push(node);
      if (node.type === 'common_word') commonNodes.push(node);
      if (node.type === 'emotion_word') emotionNodes.push(node);
      if (node.type === 'neutral_word') neutralNodes.push(node);
    });

    neutralTerms()
      .filter(item => item.term.toLowerCase() === term)
      .forEach(item => neutralItems.push(item));

    neutralConnectionResults(term)
      .filter(item => item.neutralTerm.toLowerCase() === term || item.synonym.toLowerCase() === term)
      .forEach(item => bridgeItems.push(item));
  });

  uniqueNodes(directNodes).slice(0, 6).forEach(node => {
    signals.push(node.type === 'family' ? 'direct family' : node.type === 'alias' ? 'direct alias' : 'cited color synonym');
    routes.push({
      title: `${node.label} -> ${node.family || node.id.replace('family-', '')}`,
      detail: node.metadata?.definition || node.metadata?.evidence || 'definition-backed color term'
    });
  });

  uniqueNodes(commonNodes).slice(0, 6).forEach(node => {
    signals.push('concrete association');
    const targets = outgoing(node.id)
      .filter(edge => edge.type === 'associated_color')
      .map(edge => state.nodeById.get(edge.target)?.label)
      .filter(Boolean)
      .join(', ');
    routes.push({
      title: `${node.label} -> ${targets || 'associated color'}`,
      detail: node.metadata?.contextDefinition || node.metadata?.associationBasis || 'concrete object color association'
    });
  });

  uniqueNodes(emotionNodes).slice(0, 6).forEach(node => {
    signals.push('emotion input');
    const cue = emotionPhraseCues(normalized).find(item => item.targetNodeId === node.id);
    const targets = outgoing(node.id)
      .filter(edge => edge.type === 'emotion_association')
      .map(edge => state.nodeById.get(edge.target)?.label)
      .filter(Boolean)
      .join(', ');
    routes.push({
      title: `${node.label} -> ${targets || 'emotional color route'}`,
      detail: cue?.evidence || node.metadata?.emotionDefinition || node.metadata?.associationBasis || 'contextual emotional color association'
    });
  });

  uniqueNodes(neutralNodes).slice(0, 6).forEach(node => {
    signals.push('neutral word');
    const targets = outgoing(node.id)
      .map(edge => state.nodeById.get(edge.target)?.label)
      .filter(Boolean)
      .join(', ');
    routes.push({
      title: `${node.label}${targets ? ` -> ${targets}` : ''}`,
      detail: node.metadata?.evidence || 'neutral word with cited bridge only when available'
    });
  });

  bridgeItems.slice(0, 6).forEach(item => {
    const target = state.nodeById.get(item.targetNodeId);
    signals.push('cited synonym bridge');
    routes.push({
      title: `${item.neutralTerm} -> ${item.synonym} -> ${target?.label || item.targetNodeId}`,
      detail: item.evidence
    });
  });

  neutralItems.slice(0, 6).forEach(item => {
    if (routes.some(route => route.title.toLowerCase().startsWith(item.term.toLowerCase()))) return;
    signals.push('neutral unresolved');
    routes.push({
      title: `${item.term} -> neutral`,
      detail: item.reason
    });
  });

  const senses = inputContextSenses(terms);
  senses.forEach(sense => signals.push(`sense: ${sense.shape}`));

  const hasPhrase = tokenizeInput(normalized).length > 1;
  if (hasPhrase) signals.push('phrase context');

  let stateId = 'neutral_unresolved';
  let label = 'Neutral unresolved term';
  let confidence = 'low';
  if (directNodes.length) {
    stateId = 'direct_color';
    label = 'Direct color term';
    confidence = 'high';
  } else if (emotionNodes.length) {
    stateId = 'emotion_input';
    label = 'Emotional translator input';
    confidence = 'medium';
  } else if (commonNodes.length || bridgeItems.length || neutralNodes.some(node => outgoing(node.id).length)) {
    stateId = 'semantic_bridge';
    label = 'Semantic bridge term';
    confidence = 'medium';
  } else if (hasPhrase && routes.length) {
    label = 'Context phrase';
  }

  return {
    stateId,
    label,
    confidence,
    signals: uniqueStrings(signals).slice(0, 10),
    routes: uniqueRoutes(routes).slice(0, 10),
    senses
  };
}

function resolveTranslation(query, analysis = analyzeInputContext(query)) {
  const normalized = query.toLowerCase().trim();
  const terms = uniqueStrings([normalized, ...tokenizeInput(normalized)]);
  const paths = [];

  emotionCueNodes(normalized).forEach(node => {
    emotionColorPaths(node).forEach(path => {
      const cue = emotionPhraseCues(normalized).find(item => item.targetNodeId === node.id);
      paths.push({
        ...path,
        input: normalized,
        evidence: cue ? [cue.evidence, ...path.evidence] : path.evidence
      });
    });
  });

  terms.forEach(term => {
    exactNodesByLabel(term).forEach(node => {
      if (['family', 'alias', 'synonym'].includes(node.type)) {
        const landing = landingForColorNode(node);
        if (!landing) return;
        paths.push({
          input: normalized,
          contextState: 'direct_color',
          confidence: 'high',
          nodes: [node.label],
          nodeIds: [node.id],
          edgeTypes: [],
          evidence: [node.metadata?.definition, node.metadata?.evidence, node.metadata?.definitionBasis].filter(Boolean),
          landing
        });
      }

      if (node.type === 'common_word') {
        associatedColorPaths(node).forEach(path => paths.push(path));
      }

      if (node.type === 'emotion_word') {
        emotionColorPaths(node).forEach(path => paths.push(path));
      }

      if (node.type === 'neutral_word') {
        neutralLandingPaths(node).forEach(path => paths.push(path));
      }
    });
  });

  const rankedPaths = rankTranslationPaths(uniqueTranslationPaths(paths));
  const primaryPath = rankedPaths[0];
  const primaryLanding = primaryPath?.landing || null;
  const themeRead = themeReadForTranslation(normalized, primaryPath, rankedPaths);
  const humanBridges = humanBridgesForTranslation(normalized, rankedPaths, themeRead);
  const logicChecks = logicChecksForTranslation(themeRead, humanBridges, primaryPath);

  return {
    input: normalized,
    contextState: analysis.stateId,
    confidence: primaryPath?.confidence || 'low',
    paths: rankedPaths,
    emotionalRead: emotionalReadForPath(primaryPath, normalized),
    emotionalBlend: emotionalBlendForPaths(rankedPaths, normalized),
    themeRead,
    humanBridges,
    logicChecks,
    primaryLanding,
    alternativeLandings: rankedPaths.slice(1, 5),
    evocativeSuggestions: primaryLanding ? evocativeSuggestions(primaryLanding.family) : [],
    unresolvedReason: primaryPath ? '' : unresolvedReason(terms)
  };
}

function associatedColorPaths(node, prefix = null) {
  return outgoing(node.id)
    .filter(edge => edge.type === 'associated_color')
    .map(edge => {
      const target = state.nodeById.get(edge.target);
      const landing = landingForColorNode(target);
      if (!target || !landing) return null;
      const nodes = prefix ? [...prefix.nodes, target.label] : [node.label, target.label];
      const nodeIds = prefix ? [...prefix.nodeIds, target.id] : [node.id, target.id];
      const edgeTypes = prefix ? [...prefix.edgeTypes, edge.type] : [edge.type];
      const evidence = prefix ? [...prefix.evidence, edge.evidence || edge.description].filter(Boolean) : [edge.evidence || edge.description].filter(Boolean);
      if (node.metadata?.contextDefinition) evidence.unshift(node.metadata.contextDefinition);
      return {
        input: prefix?.input || node.label.toLowerCase(),
        contextState: prefix?.contextState || 'semantic_bridge',
        confidence: prefix?.confidence || 'medium',
        nodes,
        nodeIds,
        edgeTypes,
        evidence,
        landing
      };
    })
    .filter(Boolean);
}

function emotionColorPaths(node, prefix = null) {
  return outgoing(node.id)
    .filter(edge => edge.type === 'emotion_association')
    .flatMap(edge => {
      const target = state.nodeById.get(edge.target);
      if (!target) return [];
      const next = {
        input: prefix?.input || node.label.toLowerCase(),
        contextState: 'semantic_bridge',
        confidence: prefix?.confidence || 'medium',
        nodes: prefix ? [...prefix.nodes, target.label] : [node.label, target.label],
        nodeIds: prefix ? [...prefix.nodeIds, target.id] : [node.id, target.id],
        edgeTypes: prefix ? [...prefix.edgeTypes, edge.type] : [edge.type],
        evidence: prefix ? [...prefix.evidence, edge.evidence || edge.description].filter(Boolean) : [node.metadata?.emotionDefinition, edge.evidence || edge.description].filter(Boolean)
      };
      const landing = landingForColorNode(target);
      if (landing) return [{ ...next, landing }];
      if (target.type === 'emotion_word') return emotionColorPaths(target, next);
      return [];
    });
}

function neutralLandingPaths(startNode) {
  const complete = [];
  const queue = [{
    input: startNode.label.toLowerCase(),
    contextState: 'semantic_bridge',
    confidence: 'medium',
    nodes: [startNode.label],
    nodeIds: [startNode.id],
    edgeTypes: [],
    evidence: [],
    currentId: startNode.id
  }];
  const allowed = new Set(['neutral_synonym', 'synonym_to_mapped_word', 'synonym_to_color_alias', 'associated_color']);

  while (queue.length) {
    const path = queue.shift();
    if (path.edgeTypes.length >= 4) continue;

    outgoing(path.currentId)
      .filter(edge => allowed.has(edge.type))
      .forEach(edge => {
        const target = state.nodeById.get(edge.target);
        if (!target || path.nodeIds.includes(target.id)) return;

        const next = {
          ...path,
          nodes: [...path.nodes, target.label],
          nodeIds: [...path.nodeIds, target.id],
          edgeTypes: [...path.edgeTypes, edge.type],
          evidence: [...path.evidence, edge.evidence || edge.description].filter(Boolean),
          currentId: target.id
        };

        const landing = landingForColorNode(target);
        if (landing) {
          complete.push({
            ...next,
            confidence: next.edgeTypes.length <= 3 ? 'medium' : 'low',
            landing
          });
          return;
        }

        if (target.type === 'common_word') {
          associatedColorPaths(target, next).forEach(associatedPath => {
            complete.push({
              ...associatedPath,
              confidence: associatedPath.edgeTypes.length <= 3 ? 'medium' : 'low'
            });
          });
        }

        queue.push(next);
      });
  }

  return complete;
}

function landingForColorNode(node) {
  if (!node) return null;
  if (node.type === 'family') {
    return { node, family: node.family || node.id.replace('family-', ''), kind: 'family' };
  }
  if (node.type === 'alias') {
    return { node, family: node.family, kind: 'alias' };
  }
  if (node.type === 'synonym' && node.family) {
    const familyNode = state.nodeById.get(`family-${node.family}`);
    return { node: familyNode || node, family: node.family, kind: familyNode ? 'family' : 'synonym' };
  }
  if (node.type === 'subfamily') {
    return { node, family: node.family, kind: 'bridge' };
  }
  if (node.type === 'shade') {
    return { node, family: node.family, kind: 'shade' };
  }
  return null;
}

function rankTranslationPaths(paths) {
  const confidenceRank = { high: 0, medium: 1, low: 2 };
  const kindRank = { alias: 0, synonym: 1, family: 2, bridge: 3, shade: 4 };
  return [...paths].sort((a, b) => {
    const confidence = confidenceRank[a.confidence] - confidenceRank[b.confidence];
    if (confidence) return confidence;
    const length = a.edgeTypes.length - b.edgeTypes.length;
    if (length) return length;
    const kind = (kindRank[a.landing.kind] ?? 3) - (kindRank[b.landing.kind] ?? 3);
    if (kind) return kind;
    return a.landing.node.label.localeCompare(b.landing.node.label);
  });
}

function uniqueTranslationPaths(paths) {
  const seen = new Set();
  return paths.filter(path => {
    const key = `${path.nodeIds.join('>')}|${path.landing.node.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function exactNodesByLabel(term) {
  return state.nodes.filter(node => node.label.toLowerCase() === term);
}

function evocativeSuggestions(familyId) {
  const family = state.data.families.find(item => item.id === familyId);
  if (!family) return [];
  return family.moods.slice(0, 3).map(mood => ({
    id: mood.id,
    label: mood.label,
    intensity: mood.intensity,
    names: mood.names.slice(0, 3)
  }));
}

function unresolvedReason(terms) {
  const neutral = neutralTerms().find(item => terms.includes(item.term.toLowerCase()));
  if (neutral) return neutral.reason;
  return 'No direct color, concrete association, or cited synonym path reaches a color landing.';
}

function emotionalReadForPath(path, query) {
  if (!path || !path.nodeIds?.length) return null;
  const emotionNode = path.nodeIds
    .map(id => state.nodeById.get(id))
    .find(node => node?.type === 'emotion_word');
  if (!emotionNode) return null;
  const metadata = emotionNode.metadata || {};
  const cue = emotionPhraseCues(query).find(item => item.targetNodeId === emotionNode.id);
  return {
    label: emotionNode.label,
    tone: metadata.tone || 'emotional',
    confidence: path.confidence || metadata.confidence || 'medium',
    definition: metadata.emotionDefinition || 'emotional input context',
    evidence: cue?.evidence || path.evidence?.find(item => item && item !== metadata.emotionDefinition) || metadata.associationBasis || 'contextual emotional color association'
  };
}

function emotionalBlendForPaths(paths, query) {
  const componentsByEmotion = new Map();
  paths.forEach(path => {
    const emotionNode = path.nodeIds
      ?.map(id => state.nodeById.get(id))
      .find(node => node?.type === 'emotion_word');
    if (!emotionNode || componentsByEmotion.has(emotionNode.id)) return;
    const metadata = emotionNode.metadata || {};
    const cue = emotionPhraseCues(query).find(item => item.targetNodeId === emotionNode.id);
    componentsByEmotion.set(emotionNode.id, {
      id: emotionNode.id,
      label: emotionNode.label,
      tone: metadata.tone || 'emotional',
      definition: metadata.emotionDefinition || '',
      evidence: cue?.evidence || path.evidence?.[0] || '',
      family: path.landing?.family || '',
      landingLabel: path.landing?.node?.label || '',
      nodeId: path.landing?.node?.id || ''
    });
  });

  const components = [...componentsByEmotion.values()];
  if (components.length < 2) return null;

  const paletteByFamily = new Map();
  paths.forEach(path => {
    const landing = path.landing;
    if (!landing?.family || paletteByFamily.has(landing.family)) return;
    paletteByFamily.set(landing.family, {
      family: landing.family,
      label: landing.node.label,
      nodeId: landing.node.id
    });
  });

  return {
    components: components.slice(0, 5),
    palette: [...paletteByFamily.values()].slice(0, 6)
  };
}

function themeReadForTranslation(query, primaryPath, paths) {
  const explicit = matchingThemeRoutes(query)[0];
  if (explicit) {
    return {
      id: explicit.id,
      source: explicit.source,
      filter: explicit.filter,
      theme: explicit.theme,
      route: explicit.route,
      sharedStructure: explicit.sharedStructure,
      emotionalClimate: explicit.emotionalClimate,
      boundary: explicit.boundary,
      anchorIds: explicit.anchorIds || [],
      explicit: true
    };
  }

  const emotionNode = primaryPath?.nodeIds
    ?.map(id => state.nodeById.get(id))
    .find(node => node?.type === 'emotion_word');
  const anchors = bridgeAnchorsForPaths(query, paths).slice(0, 2);
  if (!emotionNode || !anchors.length) return null;

  const emotionNodes = uniqueNodes(paths
    .flatMap(path => path.nodeIds || [])
    .map(id => state.nodeById.get(id))
    .filter(node => node?.type === 'emotion_word'));
  if (emotionNodes.length > 1) {
    return {
      id: `theme-blend-${emotionNodes.map(node => node.id).join('-')}`,
      source: 'feeling signal',
      filter: `${emotionNodes.map(node => node.label).join(' / ')} filters`,
      theme: 'blended climate',
      route: `feeling signal + ${emotionNodes.map(node => node.label).join(' / ')} filters -> blended climate`,
      sharedStructure: anchors.map(anchor => anchor.sharedStructure).join(' + '),
      emotionalClimate: 'coexisting climates: ' + anchors.map(anchor => anchor.emotionalLogic).join(' / '),
      boundary: 'This blend explains coexisting emotional climates without forcing them into one identity.',
      anchorIds: anchors.map(item => item.id),
      explicit: false
    };
  }

  const emotion = emotionNode.label;
  const anchor = anchors[0];
  const themeName = `${anchor.label.split(' / ')[0]} climate`;
  return {
    id: `theme-${emotionNode.id}-${anchor.id}`,
    source: 'feeling signal',
    filter: `${emotion} filter`,
    theme: themeName,
    route: `feeling signal + ${emotion} filter -> ${themeName}`,
    sharedStructure: anchor.sharedStructure,
    emotionalClimate: anchor.emotionalLogic,
    boundary: 'This is an emotional presentation climate, not a strict synonym or permanent identity.',
    anchorIds: anchors.map(item => item.id),
    explicit: false
  };
}

function humanBridgesForTranslation(query, paths = [], themeRead = null) {
  return bridgeAnchorsForPaths(query, paths, themeRead)
    .slice(0, 3)
    .map(anchor => {
      const fieldCount = ['myth', 'history', 'science', 'arts'].filter(field => anchor[field]).length;
      const strength = fieldCount >= 4 && anchor.sharedStructure && anchor.emotionalLogic ? 'strong' : 'weak';
      return { ...anchor, strength };
    });
}

function logicChecksForTranslation(themeRead, humanBridges, primaryPath) {
  if (!themeRead && !humanBridges.length) return null;
  return {
    items: [
      { label: 'Source', value: themeRead?.source || primaryPath?.input || 'feeling signal' },
      { label: 'Filter', value: themeRead?.filter || 'emotional color-climate filter' },
      { label: 'Shared structure', value: themeRead?.sharedStructure || humanBridges[0]?.sharedStructure || 'unresolved shared structure' },
      { label: 'Emotional climate', value: themeRead?.emotionalClimate || humanBridges[0]?.emotionalLogic || 'unresolved emotional climate' },
      { label: 'Connection strength', value: humanBridges.some(item => item.strength === 'strong') ? 'strong' : 'weak/unresolved' }
    ],
    boundary: state.data.crossDomainBridges?.boundaryChecks?.[0] || 'Bridge describes a relational state, not a fixed identity.'
  };
}

function matchingThemeRoutes(query) {
  const normalized = query.toLowerCase().trim();
  return (state.data.themeTranslator?.themeRoutes || [])
    .filter(route => (route.cues || []).some(cue => normalized.includes(cue.toLowerCase())));
}

function bridgeAnchorsForPaths(query, paths = [], themeRead = null) {
  const anchors = state.data.crossDomainBridges?.anchorFamilies || [];
  const anchorById = new Map(anchors.map(anchor => [anchor.id, anchor]));
  const selected = new Map();
  const normalized = query.toLowerCase().trim();

  (themeRead?.anchorIds || []).forEach(id => {
    const anchor = anchorById.get(id);
    if (anchor) selected.set(anchor.id, anchor);
  });

  anchors.forEach(anchor => {
    if ((anchor.cues || []).some(cue => normalized.includes(cue.toLowerCase()))) {
      selected.set(anchor.id, anchor);
    }
  });

  paths.forEach(path => {
    const family = path.landing?.family;
    if (!family) return;
    anchors
      .filter(anchor => (anchor.families || []).includes(family))
      .forEach(anchor => selected.set(anchor.id, anchor));
  });

  return [...selected.values()];
}

function inputContextSenses(terms) {
  return (state.data.inputContext?.wordSenseExamples || [])
    .filter(example => terms.includes(example.term.toLowerCase()))
    .flatMap(example => example.senses.map(sense => ({
      shape: `${example.term}: ${sense.shape}`,
      route: sense.route
    })));
}

function tokenizeInput(value) {
  return value
    .split(/[^a-z0-9-]+/i)
    .map(term => term.trim().toLowerCase())
    .filter(Boolean);
}

function uniqueStrings(items) {
  return [...new Set(items.filter(Boolean))];
}

function uniqueRoutes(routes) {
  const seen = new Set();
  return routes.filter(route => {
    const key = `${route.title}|${route.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function searchText(node) {
  const metadata = node.metadata || {};
  return [
    node.id,
    node.label,
    node.type,
    node.family,
    metadata.definition,
    metadata.contextDefinition,
    metadata.definitionPhrase,
    metadata.naturalNameBasis,
    metadata.emotionDefinition,
    metadata.tone,
    metadata.evidence,
    metadata.sourceTerm,
    metadata.associationBasis
  ].filter(Boolean).join(' ').toLowerCase();
}

function neutralTerms() {
  const byTerm = new Map();
  [
    ...(state.data.neutralWords?.unconnected || []),
    ...(state.data.commonWords?.neutralWords || []),
    ...(state.data.englishWords?.neutralWords || [])
  ].forEach(item => {
    if (!byTerm.has(item.term)) byTerm.set(item.term, item);
  });
  return [...byTerm.values()];
}

function neutralConnectionResults(query) {
  return (state.data.neutralWordConnections?.synonymBridges || [])
    .filter(item => {
      const target = state.nodeById.get(item.targetNodeId);
      return [
        item.neutralTerm,
        item.synonym,
        item.evidence,
        item.sourceTerm,
        target?.label,
        target?.family
      ].filter(Boolean).join(' ').toLowerCase().includes(query);
    })
    .sort((a, b) => a.neutralTerm.localeCompare(b.neutralTerm))
    .slice(0, 60);
}

function emotionPhraseCues(query) {
  const normalized = query.toLowerCase().trim();
  return (state.data.emotionTranslator?.phraseCues || [])
    .filter(item => normalized.includes(item.cue.toLowerCase()))
    .filter(item => state.nodeById.has(item.targetNodeId));
}

function emotionCueNodes(query) {
  return uniqueNodes(emotionPhraseCues(query)
    .map(item => state.nodeById.get(item.targetNodeId))
    .filter(Boolean));
}

function emotionRouteResults(query) {
  const normalized = query.toLowerCase();
  const matches = [
    ...state.nodes.filter(node => node.type === 'emotion_word' && searchText(node).includes(normalized)).map(node => ({ node })),
    ...emotionPhraseCues(normalized).map(cue => ({ node: state.nodeById.get(cue.targetNodeId), cue }))
  ].filter(item => item.node);

  const results = [];
  matches.forEach(item => {
    emotionColorPaths(item.node).slice(0, 3).forEach(path => {
      results.push({
        sourceNodeId: item.node.id,
        path,
        evidence: item.cue?.evidence || path.evidence[0]
      });
    });
  });

  const seen = new Set();
  return results.filter(item => {
    const key = `${item.sourceNodeId}|${item.path.landing.node.id}|${item.evidence}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 60);
}

function uniqueNodes(nodes) {
  const seen = new Set();
  return nodes.filter(node => {
    if (seen.has(node.id)) return false;
    seen.add(node.id);
    return true;
  });
}
function renderDetail() {
  const node = state.nodeById.get(state.selectedId);
  if (!node) return;

  const family = nodeColorKey(node);
  els.title.textContent = node.label;
  els.swatch.style.background = familyColor(family);
  els.swatch.style.borderBottomColor = family === 'white' ? '#d8d2c8' : familyColor(family);

  const outgoingEdges = outgoing(node.id);
  const incomingEdges = incoming(node.id);
  const directionPolicy = state.data.graph.directionPolicy || {};
  const typeInfo = nodeTypeInfo(node.type);
  const metadata = node.metadata || {};

  els.content.innerHTML = `
    <section class="detail-section">
      <h3>Node</h3>
      <div class="chip-list">
        <span class="chip">${escapeHtml(typeInfo.label)}</span>
        ${family ? `<span class="chip">${escapeHtml(family)}</span>` : ''}
        ${metadata.definitionBasis ? `<span class="chip">${escapeHtml(metadata.definitionBasis)}</span>` : ''}
      </div>
    </section>
    ${detailBlock('What This Node Means', `${escapeHtml(typeInfo.simpleDefinition)} ${escapeHtml(typeInfo.plainRole)}`)}
    ${metadata.definition ? detailBlock('Definition', metadata.definition) : ''}
    ${metadata.contextDefinition ? detailBlock('Context Definition', metadata.contextDefinition) : ''}
    ${metadata.emotionDefinition ? detailBlock('Emotion Definition', metadata.emotionDefinition) : ''}
    ${metadata.definitionPhrase ? detailBlock('Definition Phrase', metadata.definitionPhrase) : ''}
    ${metadata.naturalNameBasis ? detailBlock('Shade Naming Basis', metadata.naturalNameBasis) : ''}
    ${metadata.evidence ? detailBlock('Evidence', metadata.evidence) : ''}
    ${metadata.sourceUrl ? detailBlock('Source', `<a href="${metadata.sourceUrl}" target="_blank" rel="noreferrer">${escapeHtml(metadata.sourceName || 'Source')}</a>`) : ''}
    <section class="detail-section">
      <h3>${escapeHtml(directionPolicy.outgoingLabel || 'Routes From This Node')}</h3>
      <p class="meta">${escapeHtml(directionPolicy.outgoingDefinition || 'Edges where this node is the source.')}</p>
      <div class="edge-list">${renderEdges(outgoingEdges, 'outgoing')}</div>
    </section>
    <section class="detail-section">
      <h3>${escapeHtml(directionPolicy.incomingLabel || 'Routes Into This Node')}</h3>
      <p class="meta">${escapeHtml(directionPolicy.incomingDefinition || 'Edges where this node is the target.')}</p>
      <div class="edge-list">${renderEdges(incomingEdges, 'incoming')}</div>
    </section>
  `;
}

function detailBlock(title, value) {
  return `<section class="detail-section"><h3>${title}</h3><p class="meta">${value}</p></section>`;
}

function renderEdges(edges, direction) {
  if (!edges.length) return '<p class="meta">No connections.</p>';
  return edges.slice(0, 12).map(edge => {
    const source = state.nodeById.get(edge.source);
    const target = state.nodeById.get(edge.target);
    const selectedIsSource = edge.source === state.selectedId;
    const roleLabel = selectedIsSource ? 'starts here' : 'arrives here';
    const nextId = selectedIsSource ? edge.target : edge.source;
    return `
      <button class="edge-row ${direction === 'incoming' ? 'is-incoming' : 'is-outgoing'}" type="button" onclick="selectNode('${nextId}')">
        <strong>${escapeHtml(source?.label || edge.source)} -> ${escapeHtml(target?.label || edge.target)}</strong>
        <span class="edge-role">${escapeHtml(roleLabel)} · ${escapeHtml(edge.type)}</span>
        <span>${escapeHtml(edgeMeaning(edge))}</span>
        ${edge.evidence ? `<span class="edge-evidence">${escapeHtml(edge.evidence)}</span>` : ''}
      </button>
    `;
  }).join('');
}

function edgeMeaning(edge) {
  const meanings = {
    has_synonym: 'source color family has the target as a direct color synonym',
    has_subfamily: 'source color family connects to an in-between bridge color',
    definition_contains: 'source term definition contains or leans into the target color family',
    synonym_overlap: 'source and target share the same definition phrase',
    has_expanded_synonym: 'source alias expands to the target cited synonym word',
    shade_of: 'source color word maps to this natural shade name using its definition phrase',
    shade_of_subfamily: 'source natural shade name belongs to this in-between bridge color',
    shade_mentions_family: 'source natural shade name points to this color family through its definition phrase',
    same_term: 'source and target use the same normalized word in different graph layers',
    associated_color: 'source common word has a concrete color association with the target',
    emotion_association: 'source emotion word has a contextual translator route to the target',
    neutral_synonym: 'source neutral word connects to a cited synonym bridge',
    synonym_to_mapped_word: 'source synonym bridge reaches the target mapped common word',
    synonym_to_color_alias: 'source synonym bridge reaches the target color family or alias'
  };
  return meanings[edge.type] || edge.description || 'evidence-backed graph route';
}

function nodeTypeInfo(type) {
  const fallback = {
    family: {
      label: 'Color family',
      simpleDefinition: 'A main color group, like red, blue, green, black, or white.',
      plainRole: 'This is the broad color bucket where related color words land.'
    },
    alias: {
      label: 'Color word',
      simpleDefinition: 'A real color name that belongs to a color family.',
      plainRole: 'This is a specific color word people can search for directly.'
    },
    synonym: {
      label: 'Cited synonym',
      simpleDefinition: 'A word connected by dictionary or thesaurus evidence.',
      plainRole: 'This helps the graph move from one real word to another without guessing.'
    },
    subfamily: {
      label: 'Color bridge',
      simpleDefinition: 'An in-between color zone made from two color families, like red-orange or blue-gray.',
      plainRole: 'This makes it easier to see how one family connects to another.'
    },
    shade: {
      label: 'Shade phrase',
      simpleDefinition: 'A real definition phrase that says how a color leans, like reddish orange or bluish gray.',
      plainRole: 'This explains the exact wording that creates a cross-family connection.'
    },
    common_word: {
      label: 'Common word',
      simpleDefinition: 'An everyday word that is not a color, but can have a clear color association.',
      plainRole: 'This can suggest a color through a concrete object or idea.'
    },
    emotion_word: {
      label: 'Emotion word',
      simpleDefinition: 'A feeling word that starts an emotional translation path.',
      plainRole: 'This can suggest colors through labeled emotional context, but it is not a strict color synonym.'
    },
    neutral_word: {
      label: 'Neutral word',
      simpleDefinition: 'A word that does not safely point to a color by itself.',
      plainRole: 'This stays unresolved unless evidence or context connects it to color.'
    }
  };
  return state.data.graph.nodeTypeDefinitions?.[type] || fallback[type] || {
    label: type,
    simpleDefinition: 'A graph item.',
    plainRole: 'This participates in graph routes.'
  };
}

window.selectNode = id => {
  state.selectedId = id;
  render();
};

function drawGraph() {
  const rect = els.canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  els.canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  els.canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const visibleNodeIds = neighborhood(state.selectedId);
  const visibleEdges = visibleGraphEdges(visibleNodeIds);

  drawSpiderGuides(rect.width, rect.height);
  visibleEdges.forEach(edge => drawEdge(edge));
  [...visibleNodeIds].forEach(id => drawNode(state.nodeById.get(id)));
}

function drawSpiderGuides(width, height) {
  const selected = state.layout.get(state.selectedId);
  if (!selected) return;
  const direct = [...state.layout.values()].filter(pos => pos.ring === 1);
  const second = [...state.layout.values()].filter(pos => pos.ring === 2);
  const directRadius = direct[0] ? Math.hypot(direct[0].x - selected.x, direct[0].y - selected.y) : 0;
  const secondRadius = second[0] ? Math.hypot(second[0].x - selected.x, second[0].y - selected.y) : 0;

  ctx.save();
  ctx.strokeStyle = 'rgba(104, 112, 122, 0.18)';
  ctx.setLineDash([5, 8]);
  [directRadius, secondRadius].filter(Boolean).forEach(radius => {
    ctx.beginPath();
    ctx.arc(selected.x, selected.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  });

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(32, 37, 43, 0.55)';
  ctx.font = '11px Inter, sans-serif';
  ctx.textAlign = 'center';
  if (directRadius) ctx.fillText('direct routes', selected.x, Math.max(14, selected.y - directRadius - 10));
  if (secondRadius) ctx.fillText('next routes', selected.x, Math.min(height - 12, selected.y - secondRadius - 10));
  ctx.restore();
}

function drawEdge(edge) {
  const source = state.layout.get(edge.source);
  const target = state.layout.get(edge.target);
  if (!source || !target) return;
  const targetNode = state.nodeById.get(edge.target);
  const sourceNode = state.nodeById.get(edge.source);
  const landsOnFamily = targetNode?.type === 'family' && sourceNode?.type !== 'family';
  const landsOnBridge = targetNode?.type === 'subfamily' || targetNode?.type === 'shade';

  ctx.save();
  ctx.strokeStyle = landsOnFamily || landsOnBridge ? familyColor(targetNode.family || targetNode.id.replace('family-', '')) : edge.type === 'emotion_association' ? familyColor('emotion') : edge.type === 'has_synonym' ? '#8f352f' : edge.type === 'has_expanded_synonym' ? '#2364aa' : '#7b7f86';
  ctx.lineWidth = landsOnFamily ? 3.2 : landsOnBridge ? 2.8 : edge.source === state.selectedId || edge.target === state.selectedId ? 2.5 : 1.2;
  ctx.beginPath();
  ctx.moveTo(source.x, source.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();

  const angle = Math.atan2(target.y - source.y, target.x - source.x);
  const arrowX = target.x - Math.cos(angle) * (target.radius + 2);
  const arrowY = target.y - Math.sin(angle) * (target.radius + 2);
  ctx.beginPath();
  ctx.moveTo(arrowX, arrowY);
  ctx.lineTo(arrowX - Math.cos(angle - 0.45) * 8, arrowY - Math.sin(angle - 0.45) * 8);
  ctx.lineTo(arrowX - Math.cos(angle + 0.45) * 8, arrowY - Math.sin(angle + 0.45) * 8);
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill();
  ctx.restore();
}

function drawNode(node) {
  if (!node) return;
  const pos = state.layout.get(node.id);
  if (!pos) return;
  const family = nodeColorKey(node);
  const selected = node.id === state.selectedId;

  if (node.type === 'family') {
    drawFamilyNode(node, pos, family, selected);
    return;
  }
  if (node.type === 'subfamily') {
    drawSubfamilyNode(node, pos, family, selected);
    return;
  }
  if (node.type === 'shade') {
    drawShadeNode(node, pos, family, selected);
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, pos.radius + (selected ? 5 : 0), 0, Math.PI * 2);
  ctx.fillStyle = selected ? '#ffffff' : familyColor(family);
  ctx.fill();
  ctx.lineWidth = selected ? 4 : 1.5;
  ctx.strokeStyle = familyColor(family);
  ctx.stroke();

  ctx.fillStyle = family === 'white' || selected ? '#20252b' : '#ffffff';
  ctx.font = `${node.type === 'family' ? 700 : 600} ${node.type === 'family' ? 13 : 10}px Inter, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  wrapCanvasText(node.label, pos.x, pos.y, Math.max(42, pos.radius * 2.8), node.type === 'family' ? 14 : 11);
  ctx.restore();
}

function drawSubfamilyNode(node, pos, family, selected) {
  const width = selected ? 106 : 92;
  const height = selected ? 46 : 38;
  const color = familyColor(family);

  ctx.save();
  roundedRectPath(pos.x - width / 2, pos.y - height / 2, width, height, 18);
  ctx.fillStyle = selected ? '#ffffff' : hexToRgba(color, 0.92);
  ctx.fill();
  ctx.lineWidth = selected ? 4 : 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = selected ? '#20252b' : '#ffffff';
  ctx.font = '800 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(node.label, pos.x, pos.y - 4);
  ctx.font = '700 8px Inter, sans-serif';
  ctx.fillText('BRIDGE', pos.x, pos.y + 10);
  ctx.restore();
}

function drawShadeNode(node, pos, family, selected) {
  const size = selected ? 52 : 42;
  const color = familyColor(family);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pos.x, pos.y - size / 2);
  ctx.lineTo(pos.x + size / 2, pos.y);
  ctx.lineTo(pos.x, pos.y + size / 2);
  ctx.lineTo(pos.x - size / 2, pos.y);
  ctx.closePath();
  ctx.fillStyle = selected ? '#ffffff' : hexToRgba(color, 0.9);
  ctx.fill();
  ctx.lineWidth = selected ? 4 : 2;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = selected ? '#20252b' : '#ffffff';
  ctx.font = '700 8px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  wrapCanvasText(node.label, pos.x, pos.y, size * 0.9, 9);
  ctx.restore();
}

function drawFamilyNode(node, pos, family, selected) {
  const size = (pos.radius + (selected ? 7 : 3)) * 2;
  const x = pos.x - size / 2;
  const y = pos.y - size / 2;
  const color = familyColor(family);
  const hasCrossFamilyRoute = incoming(node.id).some(edge => edge.type === 'definition_contains' || edge.type === 'synonym_to_color_alias' || edge.type === 'associated_color' || edge.type === 'emotion_association');

  ctx.save();
  if (hasCrossFamilyRoute || selected) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, size * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(color, 0.16);
    ctx.fill();
  }

  roundedRectPath(x, y, size, size, 8);
  ctx.fillStyle = selected ? '#ffffff' : color;
  ctx.fill();
  ctx.lineWidth = selected ? 4 : 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();

  roundedRectPath(x - 5, y - 5, size + 10, size + 10, 10);
  ctx.lineWidth = hasCrossFamilyRoute ? 3 : 1.5;
  ctx.strokeStyle = hasCrossFamilyRoute ? color : 'rgba(32, 37, 43, 0.25)';
  ctx.stroke();

  ctx.fillStyle = selected || family === 'white' ? '#20252b' : '#ffffff';
  ctx.font = '800 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(node.label, pos.x, pos.y - 5);
  ctx.font = '700 8px Inter, sans-serif';
  ctx.fillText('FAMILY', pos.x, pos.y + 11);
  ctx.restore();
}

function roundedRectPath(x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const value = parseInt(clean.length === 3 ? clean.split('').map(char => char + char).join('') : clean, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapCanvasText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  words.forEach(word => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  });
  lines.push(line);
  const start = y - ((lines.length - 1) * lineHeight) / 2;
  lines.slice(0, 3).forEach((item, index) => ctx.fillText(item, x, start + index * lineHeight));
}

function neighborhood(id) {
  if (state.emotionFilter) {
    const allowed = emotionVisibleNodeIds();
    const startId = allowed.has(id) ? id : 'emotion-joy';
    const ids = new Set([startId]);
    state.edges.forEach(edge => {
      if (!isEmotionFilterEdge(edge)) return;
      if (edge.source === startId && allowed.has(edge.target) && nodePassesCategoryFilter(state.nodeById.get(edge.target))) ids.add(edge.target);
      if (edge.target === startId && allowed.has(edge.source) && nodePassesCategoryFilter(state.nodeById.get(edge.source))) ids.add(edge.source);
    });
    [...ids].forEach(nodeId => {
      state.edges.forEach(edge => {
        if (!isEmotionFilterEdge(edge) || ids.size >= 90) return;
        if (edge.source === nodeId && allowed.has(edge.target) && nodePassesCategoryFilter(state.nodeById.get(edge.target))) ids.add(edge.target);
        if (edge.target === nodeId && allowed.has(edge.source) && nodePassesCategoryFilter(state.nodeById.get(edge.source))) ids.add(edge.source);
      });
    });
    return ids;
  }

  const start = nodePassesCategoryFilter(state.nodeById.get(id)) ? id : firstFilteredNodeId();
  const ids = new Set(start ? [start] : []);
  state.edges.forEach(edge => {
    if (!edgePassesCategoryFilter(edge)) return;
    if (edge.source === start) ids.add(edge.target);
    if (edge.target === start) ids.add(edge.source);
  });
  [...ids].forEach(nodeId => {
    state.edges.forEach(edge => {
      if (!edgePassesCategoryFilter(edge)) return;
      if (edge.source === nodeId && ids.size < 90) ids.add(edge.target);
      if (edge.target === nodeId && ids.size < 90) ids.add(edge.source);
    });
  });
  return ids;
}

function visibleGraphEdges(visibleNodeIds) {
  return state.edges.filter(edge => {
    if (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target)) return false;
    if (!edgePassesCategoryFilter(edge)) return false;
    return !state.emotionFilter || isEmotionFilterEdge(edge);
  });
}

function isEmotionFilterEdge(edge) {
  return ['emotion_association', 'has_synonym', 'has_subfamily', 'definition_contains', 'shade_mentions_family', 'shade_of_subfamily'].includes(edge.type);
}

function emotionVisibleNodeIds() {
  const ids = new Set();
  state.nodes
    .filter(node => node.type === 'emotion_word')
    .forEach(node => ids.add(node.id));
  state.edges
    .filter(edge => edge.type === 'emotion_association')
    .forEach(edge => {
      ids.add(edge.source);
      ids.add(edge.target);
    });
  return ids;
}

function categoryForNode(node) {
  if (!node) return '';
  if (node.type === 'family') return 'families';
  if (node.type === 'subfamily' || node.type === 'shade') return 'bridges';
  if (node.type === 'alias') return 'aliases';
  if (node.type === 'synonym') return 'synonyms';
  return 'context';
}

function nodePassesCategoryFilter(node) {
  const category = categoryForNode(node);
  return category === 'context' || state.categoryFilters[category];
}

function edgePassesCategoryFilter(edge) {
  const source = state.nodeById.get(edge.source);
  const target = state.nodeById.get(edge.target);
  return nodePassesCategoryFilter(source) && nodePassesCategoryFilter(target);
}

function emotionPathPassesCategoryFilter(item) {
  return nodePassesCategoryFilter(item.path?.landing?.node);
}

function firstFilteredNodeId() {
  const ids = state.emotionFilter ? emotionVisibleNodeIds() : new Set(state.nodes.map(node => node.id));
  const node = state.nodes.find(item => ids.has(item.id) && nodePassesCategoryFilter(item));
  return node?.id || null;
}

function hitTest(x, y) {
  const ids = [...neighborhood(state.selectedId)];
  for (let index = ids.length - 1; index >= 0; index--) {
    const node = state.nodeById.get(ids[index]);
    const pos = state.layout.get(ids[index]);
    if (!node || !pos) continue;
    const distance = Math.hypot(x - pos.x, y - pos.y);
    if (distance <= pos.radius + 8) return node;
  }
  return null;
}

function canvasPoint(event) {
  const rect = els.canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function outgoing(id) {
  return state.edges.filter(edge => edge.source === id);
}

function incoming(id) {
  return state.edges.filter(edge => edge.target === id);
}

function familyColor(family) {
  return FAMILY_COLORS[family] || '#8d8176';
}

function nodeColorKey(node) {
  if (!node) return 'neutral';
  if (node.type === 'common_word') return 'common';
  if (node.type === 'neutral_word') return 'neutral';
  if (node.type === 'emotion_word') return 'emotion';
  return node.family || node.id.replace('family-', '');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

init();


