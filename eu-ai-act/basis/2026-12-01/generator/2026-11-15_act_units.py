#!/usr/bin/env python3
# 2026-11-15 claude-fable-5-2. Enumerates every text unit of the consolidated AI Act (Regulation (EU) 2024/1689 as amended,
# consolidated version 02024R1689-20260727, XHTML from the Publications Office) by walking the document's own markup.
# A unit is one block of text at one position: an article's paragraph, a point, a sub-point, an unnumbered subparagraph, an annex item.
# Nothing is selected or skipped by judgment: every text-bearing leaf block inside an article or annex becomes exactly one row.
# usage: act_units.py <consolidated.xhtml> <out.tsv> [--with-text]
import sys, re, hashlib, html
from html.parser import HTMLParser

src, out = sys.argv[1], sys.argv[2]; WITH_TEXT = '--with-text' in sys.argv
raw = open(src, 'rb').read(); SRC_SHA = hashlib.sha256(raw).hexdigest()

class Node:
    __slots__ = ('tag', 'attrs', 'children', 'parent')
    def __init__(s, tag, attrs, parent): s.tag, s.attrs, s.children, s.parent = tag, dict(attrs), [], parent
    def cls(s): return s.attrs.get('class', '')
    def text(s):
        return ''.join(c if isinstance(c, str) else c.text() for c in s.children)
VOID = {'br', 'img', 'hr', 'meta', 'link', 'col', 'input'}
class P(HTMLParser):
    def __init__(s): super().__init__(convert_charrefs=True); s.root = Node('root', {}, None); s.cur = s.root
    def handle_starttag(s, tag, attrs):
        n = Node(tag, attrs, s.cur); s.cur.children.append(n)
        if tag not in VOID: s.cur = n
    def handle_startendtag(s, tag, attrs): s.cur.children.append(Node(tag, attrs, s.cur))
    def handle_endtag(s, tag):
        n = s.cur
        while n is not None and n.tag != tag: n = n.parent
        if n is not None and n.parent is not None: s.cur = n.parent
    def handle_data(s, d): s.cur.children.append(d)
p = P(); p.feed(raw.decode('utf-8')); root = p.root
norm = lambda t: re.sub(r'\s+', ' ', t.replace('\xa0', ' ')).strip()

units = []      # dicts
ctx = {'chapter': '', 'section': '', 'marker': 'B'}
def emit(container, heading, path, text, kind):
    t = norm(text)
    if not t: return
    units.append({'container': container, 'heading': heading, 'path': path, 'kind': kind, 'chapter': ctx['chapter'], 'section': ctx['section'], 'marker': ctx['marker'], 'text': t})

BLOCK_TEXT = ('p', 'td', 'th', 'li')
def has_block_children(n):
    return any(not isinstance(c, str) and (c.tag in ('div', 'p', 'table', 'tr', 'td', 'tbody', 'ul', 'ol', 'li', 'dl')) for c in n.children)

def walk(n, container, heading, path, counters):
    """Walks the content of an article or annex. path is a tuple of labels; counters tracks unnumbered blocks per path."""
    last = None   # path of the most recent numbered paragraph at this level
    for c in n.children:
        here = last if last is not None else path
        if isinstance(c, str):
            if norm(c): leaf(container, heading, here, c, counters)
            continue
        k = c.cls()
        if 'modref' in k:
            m = re.search(r'[▼►]\s*([A-Z]\d*)', c.text());
            if m: ctx['marker'] = m.group(1)
            continue
        if c.tag == 'span' and 'no-parag' in k: continue           # label, consumed by the parent handler
        if c.tag == 'div' and 'norm' in k.split() and any((not isinstance(x, str)) and x.tag == 'span' and 'no-parag' in x.cls() for x in c.children):
            lab = norm(next(x for x in c.children if not isinstance(x, str) and 'no-parag' in x.cls()).text()).rstrip('.')
            last = path + (lab,)
            walk(c, container, heading, last, counters)
            continue
        if c.tag == 'div' and 'grid-container' in k:
            cols = [x for x in c.children if not isinstance(x, str)]
            lab = norm(cols[0].text()) if cols else '?'
            lab = lab if lab else '—'
            sub = counters.get(here, 0); pfx = here + ((f'¶{sub}',) if sub > 1 else ())   # a list introduced by a later subparagraph is cited through it
            for body in cols[1:]: walk(body, container, heading, pfx + (lab,), counters)
            continue
        if c.tag == 'table':
            for tr in find_all(c, 'tr'):
                cells = [norm(td.text()) for td in tr.children if not isinstance(td, str) and td.tag in ('td', 'th')]
                cells = [x for x in cells if x]
                if not cells: continue
                # a two-cell row whose first cell is a short label is a labelled point laid out as a table
                if len(cells) >= 2 and len(cells[0]) <= 8: emit(container, heading, here + (cells[0],), ' '.join(cells[1:]), 'point')
                else: leaf(container, heading, here, ' | '.join(cells), counters)
            continue
        if c.tag in ('p', 'div', 'span', 'li') and not has_block_children(c):
            if any(t in k for t in ('title-article-norm', 'stitle-article-norm', 'title-annex', 'title-division', 'eli-title')): continue
            if 'title-gr-seq' in k:
                m = re.match(r'(Section|Part|SECTION|PART)\s+([A-Z0-9]+)', norm(c.text()))
                if m: last = path + (m.group(1).title() + ' ' + m.group(2),)
                continue
            leaf(container, heading, here, c.text(), counters)
            continue
        if 'eli-title' in k: continue
        walk(c, container, heading, here, counters)

ctx_sub = {}
def leaf(container, heading, path, text, counters):
    t = norm(text)
    if not t: return
    i = counters.get(path, 0) + 1; counters[path] = i
    emit(container, heading, path + ((f'¶{i}',) if i > 1 else ()), t, 'text' if i == 1 else 'subparagraph')

def find_all(n, tag):
    for c in n.children:
        if isinstance(c, str): continue
        if c.tag == tag: yield c
        yield from find_all(c, tag)

def top(n):
    for c in n.children:
        if isinstance(c, str): continue
        k = c.cls(); cid = c.attrs.get('id', '')
        if 'modref' in k:
            m = re.search(r'[▼►]\s*([A-Z]\d*)', c.text())
            if m: ctx['marker'] = m.group(1)
            continue
        if 'title-division-1' in k:
            t = norm(c.text())
            if t.upper().startswith('CHAPTER'): ctx['chapter'] = t; ctx['section'] = ''
            elif t.upper().startswith('SECTION'): ctx['section'] = t
            continue
        if c.tag == 'div' and cid.startswith('art_') and '.' not in cid:
            title = next((norm(x.text()) for x in find_all(c, 'p') if 'title-article-norm' in x.cls()), cid)
            head = next((norm(x.text()) for x in find_all(c, 'p') if 'stitle-article-norm' in x.cls()), '')
            walk(c, title, head, (), {})
            continue
        if c.tag == 'div' and cid.startswith('anx_'):
            title = next((norm(x.text()) for x in find_all(c, 'p') if 'title-annex-1' in x.cls()), cid)
            head = ' '.join(norm(x.text()) for x in find_all(c, 'p') if 'title-annex-2' in x.cls())
            ctx['chapter'] = 'ANNEXES'; ctx['section'] = ''
            walk(c, title, head, (), {})
            continue
        top(c)
top(root)

def uid(u):
    c = u['container']
    base = ('Art ' if c.lower().startswith('article') else 'Annex ') + c.split(' ', 1)[1]
    return base + ''.join(' ' + x if x.startswith(('¶', 'Section', 'Part')) else '(' + x.strip('().') + ')' for x in u['path'])
seen = {}
with open(out, 'w', encoding='utf-8') as f:
    f.write('# source_sha256=' + SRC_SHA + '\n')
    f.write('\t'.join(['uid', 'container', 'heading', 'chapter', 'section', 'kind', 'marker', 'words', 'text_sha256'] + (['text'] if WITH_TEXT else [])) + '\n')
    for u in units:
        i = uid(u); seen[i] = seen.get(i, 0) + 1
        if seen[i] > 1: i = f'{i} #{seen[i]}'
        u['uid'] = i
        f.write('\t'.join([i, u['container'], u['heading'], u['chapter'], u['section'], u['kind'], u['marker'], str(len(u['text'].split())), hashlib.sha256(u['text'].encode()).hexdigest()] + ([u['text']] if WITH_TEXT else [])) + '\n')
import collections
arts = collections.OrderedDict()
for u in units: arts.setdefault(u['container'], 0); arts[u['container']] += 1
print('source sha256', SRC_SHA[:16], '| units', len(units), '| containers', len(arts), '| articles', sum(1 for a in arts if a.lower().startswith('article')), '| annexes', sum(1 for a in arts if a.lower().startswith('annex')))
print('words', sum(len(u['text'].split()) for u in units), '| duplicate ids disambiguated', sum(1 for v in seen.values() if v > 1), '| markers', dict(collections.Counter(u['marker'] for u in units)))
print('units per container:', ' '.join(f"{a.replace('Article ', 'A').replace('ANNEX ', 'Anx')}:{n}" for a, n in arts.items()))
