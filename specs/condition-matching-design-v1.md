# 条件適合方式設計 v1

## 概要

与えられたシードについて、各 Holy Mountain の初期ドローとリロールドローにおけるパーク出現位置をモデル化し、
条件集合をすべて満たせるかを判定する。判定は、条件を山昇順に割り当てる単一の前進バックトラックで行う。
パークの取得は表示枠の拡張（APS）と、特定パークのドロー対象からの除外（スキップ）を引き起こすため、
各局面でそれまでの取得列からテーブルを再構築する。

---

## 実装状況

| 設計要素 | 状態 | 対応 issue |
|---|---|---|
| 1 HM = 1 選択の重複排除（二部マッチング） | ✅ 実装済み（PR #59） | #58 |
| `build_table`（APS による幅拡張） | ❌ 未実装 | #61 |
| 除外（`mark_removed` / スキップ集合） | ❌ 未実装 | #61 |
| 単一前進バックトラック（`search()`） | ❌ 未実装 | #62 |
| `reroll_ok`（グローバル単調進行） | ❌ 未実装 | #62 |

---

## デッキとドローモデル

```
D       : ベースパークデッキ（リスト）。各パークの位置は固定で、除外後もずれない。
L = |D| : デッキ長。シード依存で、実際の生成リストから導出する（定数として固定しない）。
          除外が起きても L（座標空間）は不変。
```

- グローバルドローポインタ。X 方向と R 方向は同一の `D` を共有する。
  - **front**: 先頭から前進。各 Holy Mountain の初期ドロー（山ごとに `width` 個を表示するまで進む）。
  - **back** : 末尾から後退し、**逆順**にドロー。リロールドロー（並びは `D` の逆順になる）。
- front と back は同一の `D` を共有する。両者の交差の有無に関わらず `D` はそのまま用いられ、
  最大取得数に達していないパークはドロー対象となる。端に到達した場合はループする。
  現実的なプレイ範囲では端到達・ループは発生しないため、本判定では無視してよい。

### 除外（ドロー時スキップ）

```
非スタックパークを取得     → 以降のドローでスキップ対象になる
最大スタック数を持つパーク → 規定回数取得した時点でスキップ対象になる
```

- 「デッキから物理的に削除して詰める」のではなく、**ドロー時に該当位置をスキップする**。位置は固定でずれない。
- `perkX` までドロー済みなら、それ以前のパークが除外されても次のドローは `perkX+1`（`perkX+1` が除外済みなら更にその次）。
- したがって、すでに通過した（ポインタ後方の）パークの除外は以降のドローに影響しない。
  影響するのはポインタ前方の除外のみで、到達時にスキップされる。back 側も同じ。
- `L` は不変。back の起点 `r_head = L` も固定。

> APS（Extra Perk）は最大 5 スタック。6 個目以降はスキップ対象となり、
> `find_slots` が空を返すため自然に不適合となる（個別の上限チェックは不要）。

---

## 表示インデックス計算

`build_table(D, aps_events, removed)` は固定デッキ `D`、APS 取得イベント、スキップ対象集合 `removed` から
位置認識テーブルを生成する。`D` は不変。

**X 方向（front, 前から走査）**
```
pos = 1
for x in 1..N:                                    # 山は 1..N を順に訪問
    x_head = pos
    width  = 3 + |{ aps : px < x_head }|          # x_head 以前に取得した APS 数
    drawn  = []
    while |drawn| < width and pos <= L:
        if D[pos] not in removed:
            drawn.append((pos, D[pos]))           # 表示される width 個
        pos += 1                                   # 除外位置も通過して進む（スキップ）
    x_slots[x] = drawn
```

**R 方向（back, 後ろから走査・逆順）**
```
pos = L
for r in 1..M:
    r_head = pos
    width  = 3 + |{ aps : pr >= r_head }|         # r_head 以降に取得した APS 数
    drawn  = []
    while |drawn| < width and pos >= 1:
        if D[pos] not in removed:
            drawn.append((pos, D[pos]))           # 逆順
        pos -= 1
    r_slots[r] = drawn
```

（逆順ドローのため、R 方向の窓内の並びは `D` の逆になる。条件パークが窓内に存在するかの判定＝メンバシップには
影響しないが、スロット順を見る条件では考慮する。）

---

## アルゴリズム（単一前進バックトラック）

```
function solve(conditions):
    return search(conditions, assigned={},
                  last_m=0, max_r=0, aps_events=[], used_m={},
                  removed={}, counts={})

function search(conditions, assigned, last_m, max_r, aps_events, used_m, removed, counts):
    if all conditions assigned:
        return True

    table = build_table(BASE_DECK, aps_events, removed)   # 固定デッキ＋現 APS 幅＋現スキップ集合

    for c in (未割当の conditions):                        # 順序は固定しない
        for (m, r, px, pr) in find_slots(table, c):
            if m <= last_m: continue                       # 山は厳密増加（重複排除も兼ねる）
            if m in used_m: continue                       # 保険
            if not reroll_ok(max_r, r): continue

            (new_removed, new_counts) = mark_removed(removed, counts, c)  # 最大到達でスキップ追加
            new_aps   = aps_events + ([(px, pr)] if c.is_aps else [])
            new_max_r = max(max_r, r)

            assigned[c] = (m, r); used_m.add(m)
            if search(conditions, assigned, m, new_max_r, new_aps, used_m, new_removed, new_counts):
                return True
            used_m.remove(m); del assigned[c]

    return False
```

### reroll_ok

リロールポインタはグローバルに単調進行する。

```
function reroll_ok(max_r, r):
    if r == 0:  return True       # 非リロール取得はポインタを進めないため常に可
    return r > max_r              # リロール位置はこれまでの最大より厳密に大きい
                                  # （max_r == 0 のとき、初回リロール r>0 は常に真）
```

### mark_removed

```
function mark_removed(removed, counts, c):
    counts[c.perk] += 1
    if counts[c.perk] >= max_stack(c.perk):    # 非スタックは max_stack = 1
        return (removed ∪ {c.perk}, counts)
    return (removed, counts)
```

`D` は変更せず、`removed`（スキップ対象集合）だけを更新する。

---

## 到達不可能ステートの排除

| 観点 | 排除方法 |
|---|---|
| テーブルの整合 | 前進パスでは各局面の取得済みパーク列が確定し、テーブルが一意に定まる |
| 山の順序・重複 | `m <= last_m`（厳密増加）＋ `used_m` |
| リロール順序 | `reroll_ok(max_r, r)`（グローバル単調） |
| 幅拡張の伝播 | APS 取得を `aps_events` に積み、次局面以降の `build_table` に反映 |
| 除外の伝播 | 取得で `removed` に追加し、次局面の `build_table` がドロー時スキップに反映 |

---

## 前提・残課題

- 取得は条件パークのみと仮定する。中間の山で任意の追加取得を行うと以降のドローでスキップが増え後続位置が変わりうるが、
  探索空間が爆発するため既定では非取得（スキップ＝条件外パークは取らない）とする。必要なら任意取得を探索分岐として拡張可能。
- front の前進は山の訪問ごとに発生し、取得有無に依存しない（除外位置は通過してスキップ）。
  `mark_removed` は取得時のみ作動する。
- `L` は定数として固定せず、シードごとの実生成リストから求める。
