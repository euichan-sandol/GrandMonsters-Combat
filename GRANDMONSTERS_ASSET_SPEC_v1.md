# 그랜드 몬스터즈 에셋 규격 v1

Dec 24, 2026 · @산돌이

## 한눈에 보기

새 캐릭터·무기·이펙트는 지금 돌아가는 v2.3 규격(48px 칸 14×5, 발 기준점 24,46, 손 소켓, 코드 미세 움직임)에 맞추면 기존 것과 부딪히지 않아요. 다만 이름·버전·경로를 적는 곳이 서너 군데로 흩어져 있어서, 업데이트 때 한 곳만 바꾸고 나머지를 빠뜨리는 게 가장 큰 충돌 원인이에요.

읽은 범위: Google Drive `Colab Notebooks/GrandMonsters`의 `assets/` 전체 목록, 리그·몬스터·맵·아이콘 JSON 11개, `server.mjs` 파일 경로표, `skin-rig.mjs`, `weapon-art.mjs`, `weapon-skins.mjs`, `glow-cache.mjs`, `play/index.html`, `derpy.mjs`, `lite.mjs`, 보스 화면 파일 3개, `tools/` 전처리 스크립트 6개, `CURRENT_STATUS.md`. 인간·고블린 아틀라스 2장은 직접 열어 크기와 픽셀을 쟀어요. 파일은 하나도 고치지 않았어요.

꼭 지킬 5가지:

1. 플레이어 캐릭터는 48×48 칸, 5방향 × 14프레임(672×240 한 장), 발 기준점 (24,46). 무기는 그림에 넣지 말고 손 소켓에 따로 붙인다.
2. 움직임은 그림 프레임 + 코드 미세 움직임(숨쉬기·먼지·예비 동작·반동)로 나눈다. 미세 움직임은 그림을 바꾸지 않고 코드 값만 쓴다.
3. 새 에셋은 `assets/<이름>-v<판>-<출처>/` 폴더 하나, 만든 스크립트 하나(`tools/build_<이름>_v<판>.py`)로 다시 만들 수 있어야 한다.
4. 그림을 바꾸면 캐시 표시(`?v=`)를 올리고, 그 값을 적는 모든 곳을 같이 바꾼다(아래 표 참고).
5. `server.mjs`의 경로표에 새 파일을 적지 않으면 게임에서 404가 난다.

## 현재 규격

지금 게임이 실제로 읽는 값이에요. 숫자는 모두 파일에서 확인했어요.

### 플레이어 캐릭터 (스킨-리그 v2.3)

| 항목 | 값 | 근거 |
| --- | --- | --- |
| 몸 아틀라스 | `<이름>_body_48x48.png`, 672×240 = 14열 × 5행, 한 칸 48×48 | 인간·고블린 PNG 직접 확인 |
| 방향(행 순서) | down, down-right, right, up-right, up. 왼쪽은 좌우 반전 | 리그 JSON `directions`, `facingFrom()` |
| 프레임(열 순서) | idle 0–1, walk 2–5, attack 6–9, skill 10–11, hit 12, down 13 | 리그 JSON `states` (5직업 동일) |
| 프레임 시간(ms) | idle 500, walk 120, attack 90, skill 160, hit 250, down 1000 | `skin-rig.mjs` DURATION |
| 발 기준점 | (24,46). 실제 발끝은 y=44–45, 머리 끝 y=1–9 → 몸 키 약 44px | 아틀라스 측정 |
| 손 소켓 | `frameSockets[방향][프레임]` = mainHand·offHand의 x, y, angle(도) | 리그 JSON, 방향마다 14개 |
| 몸 뒤로 그릴 손 | `behindBody` (예: right는 offHand, up 계열은 양손) | 리그 JSON |
| 그리는 캔버스 | 160×144, 48칸은 (56,48)에 놓음. 큰 무기 여백 | `skin-rig.mjs` VIEW |
| 화면 배율 | 리그 1px = 게임 논리 0.5625px (27×3÷144) | `RIG_SCALE` |
| 픽셀 | 반투명 0개, 최근접 그리기(`imageSmoothingEnabled=false`) | 아틀라스 측정, `drawRig` |
| 등록 직업 | human(0), elf(10), skeleton(4), goblin(2), slime\_nun(11). 괄호는 species 번호 | `CHARACTERS`, `RIG_OF` |

### 무기

| 종류 | 만드는 방법 | 크기·기준 | 근거 |
| --- | --- | --- | --- |
| T1 검·방패·활·지팡이 | 코드로 그린 도트(`weapon-art.mjs`), 1px 외곽선 `#1c1420` | 몸 키 44 기준 길이: 검 32/46/60, 방패 23/28, 활 34/50, 지팡이 38/58. grip은 함수가 계산 | `WEAPON_SIZE` |
| 고블린·수녀 무기 | PNG (`hammer_wood`, `axe_iron`, `hammer_war`, `cross_*`) | grip은 리그 JSON `equipment` | 리그 JSON |
| T2·T3 무기 20종 | `source-sheet.png`(5×4, 마젠타 배경) → `tools/slice-weapons.py` | 아이콘 96px, 손 그림은 긴 변 16–45px, 외곽선 `#141114`, 20색 | `SKINS`, `LEN` |
| 강화 오라 | 코드. +3 하늘 `#a8e0ff`, +5 사파이어 `#1fb4ff`, +6 금 `#ffc21a`. 몸 뒤에만 깔림 | `AURAS` |  |

그리는 순서: 몸 뒤 손 → 몸 → 몸 앞 손 → 베기 아크 또는 투사체. T2·T3는 `skinInFront`가 앞뒤를 정해요(down 계열은 앞, up 계열은 뒤, right는 활·성서·완드만 앞).

### 몬스터·보스·NPC

| 종류 | 칸·프레임 | 기준 | 근거 |
| --- | --- | --- | --- |
| 일반 몬스터 8종 | 종마다 캔버스 다름(62×65 \~ 156×98), 화면 크기의 2배로 저장. idle\_0·idle\_1·attack\_0·attack\_1·hit 5장 | 오른쪽 보기, 화면 폭 = `logicalWidth` | `monsters_v2.3.json` |
| 어두운 숲 2종 | 위 5장 + walk\_0·walk\_1 = 7장 | poison\_slime 122×73, moss\_goblin 94×90 | `zone4_v2.3.json`, `derpy.mjs` WALKERS |
| 꾸르탄 | 칸 320×210, 5동작 × 4장, 화면 배율 0.4952 | 발 기준점 (160,194) | `boss_rig_v2.3.json` |
| 골렘 로드 | 칸 300×200, 5동작 × 4장 | 발 기준점 (150,190) | `golem_rig_v2.3.json` |
| 버섯킹 | 5동작 × 4장, 캔버스 252×154 | JSON 없음, 화면 코드에 직접 | `zone4_v2.3.json`, `mush-view.mjs` |
| 상점 NPC 2명 | 48×48 대기 2장, 600ms | 발 기준점 (24,46), 몸 키 36–37px | `shop_npcs_v2.3.json` |

### 맵·UI·소리

| 종류 | 규격 | 근거 |
| --- | --- | --- |
| 바닥 타일 | 32×32 논리 px (원본 2.5배 축소) | `map_v2.3.json`(derpy), `map-view.mjs` TILE |
| 소품 | 크기 자유, 발 y로 앞뒤 정렬(zIndex = y%×10) | `map-view.mjs` |
| 화산 | `v_` 접두어 타일 32×32와 소품 | `build_volcano.py` |
| 좌표 | 화면 기준 480×270 논리 px, x% = px÷4.8, y% = px÷2.7 | `volcano-terrain.mjs` 등 |
| HUD 아이콘 8개 | 176×176, 최근접 | `icons_v2.3.json` |
| 선택창 그림 | 높이 420px | `build_charselect.py` |
| 기타 | 글꼴 Jua(OFL), PWA 아이콘 180·192·512, 타이틀 JPG | `server.mjs` |
| 소리 | 파일 없음. `sound.mjs`가 Web Audio로 합성(효과음 11종 + 구역별 BGM) | `sound.mjs`, 상태 기록 |

### 이펙트

대부분 코드로 그려요(`combat-fx.mjs`, 입자 최대 120개). 그림 파일 이펙트는 `slash_1·2`, `shock_1·2`, `holy_ring`, `holy_wave`, `smear`, `arrow`, `magic_orb` 9개이고, 색만 바꾼 변형은 이름에 `:`를 붙여 만들어요(`magic_orb:fire`, `arrow:bow_long`). 번지는 빛은 `glow-cache.mjs`의 `halo()`로 한 번 만들어 재사용해요.

## 미세 움직임 층 (생동감 규칙)

생동감은 그림이 아니라 코드가 만들어요. 그래서 새 그림은 "가만히 서 있는 도트"만 잘 그리면 되고, 아래 값들이 자동으로 얹혀요. 이 값들은 그림을 바꿔도 그대로 두는 게 원칙이에요.

| 움직임 | 지금 값 | 어디서 | 저사양·동작 줄이기 |
| --- | --- | --- | --- |
| 숨쉬기(캐릭터) | 대기 때 세로 1 → 1.03배, 2.2초 주기, 축은 발 쪽(65.3%) | `index.html` `hero-breathe` | 꺼짐 |
| 발걸음 먼지 | 걸을 때 발밑에 200ms마다 1번 | `index.html` `fx.step` | 꺼짐 |
| 근접 예비 동작 | 무기별 70–120ms 당겼다가 내려침. 당길 때 가로 +8%·세로 −11%, 뻗을 때 3px 앞으로 | `skin-rig.mjs` `WINDUP`, `meleePose` | 유지 |
| 3타 궤적 | 2타는 아래→위, 3타는 머리 위로 크게 | `drawRig` combo, `finisher-look.mjs` | 유지 |
| 활·지팡이 모으기 | 발사 직전 시위 당김(최대 9px)·구체 응축 | `chargeAt`, `shoot` | 유지 |
| 피격 반동(캐릭터) | 기울었다 펴지는 `ouch` 키프레임 | `derpy.mjs` | 동작 줄이기에서 꺼짐 |
| 몬스터 몸짓 | `bonk`(고꾸라지기), 슬라임 통통, 버섯 부풀기, 고블린 휘청, `squish`, `faceplant`, `tumble`, `popIn` | `derpy.mjs` | 유지 |
| 몬스터 2컷 대기 | 520ms마다 교체, 개체마다 시작 시점 어긋남(id×137ms) | `mobFrame` | 유지 |
| NPC | 2컷 1.2초 교체 + 세로 ±2.5% 숨쉬기 | 상태 기록 | 꺼짐 |
| 강화 오라 | 1.4–1.8초 호흡 + 반짝이 1–5개 | `weapon-skins.mjs` `AURAS` | 고정 빛만 |

새 에셋에 적용할 규칙:

- 프레임 안에 숨쉬기·먼지·오라를 그려 넣지 않는다. 코드와 겹쳐서 두 번 움직여요.
- 발 위치는 모든 프레임에서 기준점(24,46) 근처에 고정한다. 걷기에서 몸이 들썩이는 건 1px까지(고블린 걷기 수정 때 정한 값).
- 새 몬스터는 `derpy.mjs`에 자기 몸짓이 없으면 `bonk`를 쓴다. 비슷한 몬스터는 `SAME` 표로 기존 몸짓을 빌린다.
- 저사양 모드에서 꺼지는 것은 장식뿐이다. 타격 판정과 연결된 예비 동작은 끄지 않는다.

## 이름·폴더·버전·캐시 규칙

지금은 캐릭터 하나가 다섯 가지 이름으로 불려요. 새 캐릭터를 넣을 때 다섯 칸을 모두 채워야 해요.

| 직업 | species 번호 | 코드 키 | 주소 앞부분 | 폴더 | 리그 파일 |
| --- | --- | --- | --- | --- | --- |
| 인간 기사 | 0 | human | /human-v23/ | human-v2.3-gemini | human\_rig\_v2.3.json |
| 엘프 궁수 | 10 | elf | /elf-v23/ | elf-archer-v2.3-gemini | elf\_archer\_rig\_v2.3.json |
| 스켈레톤 마법사 | 4 | skeleton | /skeleton-v23/ | skeleton-mage-v2.3-gemini | skeleton\_mage\_rig\_v2.3.json |
| 고블린 분쇄자 | 2 | goblin | /goblin-v23/ | goblin-v2.3-gemini | goblin\_rig\_v2.3.json |
| 슬라임 수녀 | 11 | slime\_nun | /slime-nun-v23/ | slime-nun-v2.3-gemini | slime\_nun\_rig\_v2.3.json |

### 지금 쓰는 규칙 (파일에서 확인)

- 폴더: `assets/<이름>-v2.3-<출처>/`. 출처는 대부분 `gemini`이고, 골렘 로드·화산은 출처 없이 `-v2.3`, 선택창은 `charselect-v2`, 타이틀은 `title-v1`.
- 원본 시트: `Visuals/GM-<내용>-v2.3.png` 또는 폴더 안 `source-sheet.png`. 만드는 스크립트는 `tools/build_<이름>_v23.py`.
- 파일 이름: 영문 소문자 + 밑줄. 프레임은 `<동작>_<번호>.png`(0부터).
- 서버 주소: `server.mjs`의 `files` 표에 파일마다 적힌 것만 열림. 예외로 `/volcano/`는 폴더 안 파일을 전부 열고, `/map/`은 `map_v2.3.json`의 sprites 목록을 따름.
- 서버는 모든 정적 파일에 `Cache-Control: no-cache`를 보냄.

### 캐시 표시(`?v=`)가 적힌 곳

| 대상 | 지금 값 | 적힌 곳 |
| --- | --- | --- |
| 고블린 몸·무기·선택창 | goblin2 | `skin-rig.mjs` CHARACTERS, `index.html` 선택창 2곳 |
| 수녀 몸·무기 | nun1 | `skin-rig.mjs`, `index.html` |
| 수녀 선택창 그림 | nun2 | `index.html` |
| T2·T3 무기 | w2 | `weapon-skins.mjs` SKIN\_VERSION |
| 꾸르탄 | crown1 | `boss-view.mjs` 2곳 |
| 골렘 로드 | golem1 | `golem-view.mjs` |
| 버섯킹 | mush1 | `mush-view.mjs` |
| 화산 타일·소품 | volcano1 | `map-view.mjs` 2곳 |
| 인간·엘프·스켈레톤, 일반 몬스터, 맵, UI, NPC | 없음 | — |

## 충돌 위험과 고칠 제안

위에서부터 업데이트 때 터질 가능성이 큰 순서예요. "확인한 사실"은 파일에서 본 것이고, "제안"은 제 제안이에요. 아직 아무것도 고치지 않았어요.

| # | 위험 | 확인한 사실 | 제안 |
| --- | --- | --- | --- |
| 1 | 파일 목록이 3곳에 따로 있음 | 직업별 파일 이름이 `server.mjs` 경로표, `skin-rig.mjs` CHARACTERS.items, `index.html` 선택창에 각각 손으로 적혀 있음 | 에셋 목록 파일(`assets/manifest.json`) 하나를 두고 서버 경로와 화면이 모두 그걸 읽게 한다 |
| 2 | 캐시 표시가 제각각 | 수녀 몸은 nun1, 선택창은 nun2. 고블린 goblin2는 3곳에 따로 적힘. 상태 기록은 무기 `?v=w1`이라 했지만 코드는 `w2` | 폴더마다 버전 하나를 manifest에만 적고, 코드는 그 값을 가져다 쓴다. 또는 파일 내용 해시를 자동으로 붙인다 |
| 3 | 한 캐릭터에 이름 5개 | species 번호, 코드 키, 주소, 폴더, 리그 파일이 모두 다름. `slime_nun`(밑줄)과 `slime-nun`(하이픈)이 섞임 | 새 에셋부터 ID 하나(예: `slime-nun`)를 폴더·주소·파일 앞부분에 같이 쓰고, species 번호는 manifest 한 곳에서만 잇는다 |
| 4 | 리그 JSON의 무기 이름이 실제와 다름 | 인간 JSON은 `weapon_shortsword`·`weapon_greatsword`를 적지만 게임은 코드 무기 `weapon_wood/iron/greatsword`로 덮어씁니다. PNG 3개는 불러오기만 하고 안 씁니다 | 리그 JSON에는 몸 정보(소켓·방향·프레임)만 두고, 무기 grip은 무기 쪽 파일에만 둔다 |
| 5 | 무기 이름 규칙 3가지 | T1 `weapon_iron`(밑줄), T2·T3 `sword-t2`(하이픈), 고블린 `hammer_wood`. 외곽선 색도 `#1c1420`과 `#141114` 두 가지 | `<종류>-t<단계>` 하나로 통일(예: `sword-t1`, `hammer-t1`). 외곽선 색 하나를 정한다 |
| 6 | 몬스터 이름이 구역끼리 겹침 | 화산은 어두운 숲의 `poison_slime`·`moss_goblin`을 그대로 쓰고 이름만 다르게 적음. 제가 읽은 화면 코드에는 화산 이름표를 불러오는 곳이 없었음. `goblin`은 몬스터이자 직업 키 | 몬스터 ID를 구역별로 따로 두거나(예: `fire-slime`), 같은 그림을 쓸 때는 manifest에 "그림은 poison\_slime 사용"으로 적는다 |
| 7 | 몬스터 프레임 수가 2가지인데 주소는 하나 | `/mobs/`에 5장짜리 8종과 7장짜리 2종이 섞임. 구분은 `derpy.mjs` WALKERS 목록에만 있음 | 몬스터마다 프레임 목록을 JSON에 적고, 화면은 그 목록을 따른다 |
| 8 | 보스 3종의 기준이 다름 | 꾸르탄만 리그 JSON을 읽음. 골렘 JSON은 서버가 내보내지 않고, 버섯킹은 JSON 자체가 없음(화면 코드에 직접) | 보스도 꾸르탄처럼 `cell`·`pivot`·`scale`·`frames`를 담은 JSON을 두고 화면이 그걸 읽게 한다 |
| 9 | 화산 폴더는 넣는 즉시 공개 | `/volcano/`는 폴더 안 파일을 모두 열어둠. 임시 파일이나 같은 이름 파일도 그대로 나감 | 다른 폴더처럼 목록에 있는 파일만 열게 한다 |
| 10 | 다시 만들면 손질이 사라짐 | 인간은 `build_human_v23_gemini.py` 뒤에 행 교체 스크립트 3개를, 엘프는 1개를 순서대로 돌려야 함(상태 기록에 주의 문구만 있음) | 직업마다 "다시 만들기" 스크립트 하나가 교체까지 순서대로 돌리게 한다 |
| 11 | 도트가 흐려질 수 있는 축소 | 인간 몸은 평균 축소(INTER\_AREA)라 아틀라스 한 장에 색이 4만 5천 개, 고블린도 약 3만 개. 상태 기록에는 "최근접 이웃"이라고 적힌 곳이 있음 | 축소 방식을 하나로 정하고, 마지막에 색 수를 줄이는 단계(예: 32색)를 넣을지 정한다 |
| 12 | 안 쓰는 폴더가 같은 이름으로 남아 있음 | `map-v2.3-gemini`와 `map-derpy-v2.3-gemini`는 같은 이름(`grass_0` 등)에 크기가 다름(66px vs 32px). `shop-npcs-v2.3-gemini`, `field-mobs-placeholder`, `play/sprites` 도 남아 있음 | 안 쓰는 폴더를 `assets/_old/`로 모으거나 이름 끝에 `-unused`를 붙인다 |

## 새 에셋 추가 체크리스트

지금 코드 그대로에서 충돌 없이 넣는 순서예요. 위 제안(manifest 등)을 하게 되면 이 목록이 짧아져요.

### 새 직업(플레이어 캐릭터)

- [ ] 원본 시트는 `Visuals/GM-<이름>-5Dir-MicroAnim-v2.3.png`로 저장하고, 행 5개(down, down-right, right, up-right, up) × 열 14개(idle 2, walk 4, attack 4, skill 2, hit 1, down 1) 순서를 지킨다
- [ ] `tools/build_<이름>_v23.py`가 48×48 아틀라스(672×240), 반투명 0, 발 기준점 (24,46), 몸 키 약 44px로 만든다
- [ ] 리그 JSON에 `version`, `character`, `frameSize`, `pivot`, `directions`, `states`, `behindBody`, `equipment`(grip), `loadouts`, `frameSockets`(방향마다 14개)를 모두 넣는다
- [ ] 무기는 몸 그림에 넣지 않고 손 소켓에 붙인다. 원거리면 `ranged`(weapon, projectile, vfx, aim, speed)도 넣는다
- [ ] species 번호는 12부터 새로 쓴다. 지금 쓰는 번호는 0, 2, 4, 10, 11이고, 1·3·5\~9는 예전 종족이라 옛 캐릭터가 그 번호로 접속할 수 있다
- [ ] 이름을 넣는 5곳을 모두 채운다: `skin-rig.mjs` CHARACTERS, `index.html` RIG\_OF와 선택창 목록과 speciesNames, `server.mjs` 경로표와 PLAYABLE
- [ ] 선택창 그림은 `assets/charselect-v2/<키>.png`, 높이 420px
- [ ] `?v=<키>1`을 붙이고, 같은 값을 `skin-rig.mjs`와 `index.html` 양쪽에 적는다
- [ ] 미리보기 `rig-preview.html?c=<키>`로 5방향 무기 위치를 확인하고, 숨쉬기·먼지가 두 번 겹쳐 보이지 않는지 본다

### 새 무기

- [ ] 직업 기본 무기면 `weapon-art.mjs`에 코드로 그리거나 PNG + 리그 JSON grip 중 하나만 쓴다(둘 다 두지 않는다)
- [ ] T2·T3 상위 무기면 `source-sheet.png`에 칸을 더하고 `slice-weapons.py`의 `LEN`과 `weapon-skins.mjs`의 `SKINS`(grip), `HOLD`에 같은 ID로 넣는다
- [ ] 외곽선 1px, 반투명 없음. 크기는 몸 키 44px 대비 길이로 정한다
- [ ] 그림을 바꿨으면 `SKIN_VERSION`을 올린다

### 새 몬스터·보스

- [ ] 일반 몬스터: 오른쪽 보기, 화면 크기의 2배 캔버스, 5장(걷는 종류는 7장). 이름은 다른 구역·직업 키와 겹치지 않게 한다
- [ ] `monsters_v2.3.json`(또는 구역 JSON)에 canvas·logicalWidth를, `field-terrain.mjs`의 `MOB_LOOK` 같은 이름표에 \[이름, 폭\]을 넣는다
- [ ] 걷기 컷이 있으면 `derpy.mjs` WALKERS에, 몸짓을 빌릴 거면 `SAME`에 넣는다
- [ ] 보스: 5동작 × 4장, 고정 칸과 발 기준점을 JSON에 적고 `?v=<이름>1`을 붙인다
- [ ] `server.mjs` 경로표에 파일을 전부 적는다

### 새 이펙트·맵 소품·UI

- [ ] 이펙트는 먼저 코드(`combat-fx.mjs`)로 되는지 본다. 그림이 필요하면 리그 폴더의 items에 넣고 `setFxImages`에 연결한다. 색만 다르면 `이름:변형` 방식으로 만든다
- [ ] 맵 바닥은 32×32, 소품은 `map_v2.3.json`의 sprites에 kind·w·h를 적는다. 화산처럼 새 구역이면 접두어(`v_`)를 붙인다
- [ ] HUD 아이콘은 176×176, 최근접으로 키운다
- [ ] 소리는 파일 없이 `sound.mjs`에 이름을 하나 더한다

### 마무리

- [ ] `node --test *.test.mjs`, `node smoke.mjs` 통과
- [ ] 저사양 모드와 동작 줄이기 설정에서 장식만 꺼지는지 확인
- [ ] `CURRENT_STATUS.md`에 원본, 스크립트, 폴더, 캐시 값, 다시 만드는 순서를 적는다

## 확인 못 한 것과 근거

확인 못 한 것:

- 엘프·스켈레톤·수녀 아틀라스의 실제 픽셀 크기·색 수. 리그 JSON과 상태 기록은 같은 규격이라고 적혀 있어요.
- 화산 몬스터 이름이 게임 화면에 어떻게 뜨는지. 화면 코드에서 화산 이름표를 불러오는 곳을 못 찾았지만, `play/` 파일 전부를 열어 보진 않았어요.
- 폴더 안 모든 PNG가 서버 경로표와 하나씩 맞는지. 주요 폴더만 대조했어요.
- `combat-fx.mjs`의 이펙트별 색·크기 값. 이펙트 그림 파일 목록과 구조만 확인했어요.
- H드라이브의 PC 파일과 Drive 복사본이 지금 완전히 같은지. Drive에서 읽었고, 마지막 동기화는 2026-12-23 15:39(UTC) 무렵이에요.

근거 파일(모두 Drive `Colab Notebooks/GrandMonsters`):

- 규격 숫자: `assets/*/*_rig_v2.3.json`, `monsters_v2.3.json`, `zone4_v2.3.json`, `shop_npcs_v2.3.json`, `map_v2.3.json`, `icons_v2.3.json`
- 그리는 방식: `skin-rig.mjs`, `weapon-art.mjs`, `weapon-skins.mjs`, `glow-cache.mjs`, `play/derpy.mjs`, `play/lite.mjs`, `play/map-view.mjs`, `play/boss-view.mjs`, `play/golem-view.mjs`, `play/mush-view.mjs`, `play/index.html`
- 서버 경로·캐시: `server.mjs` 281\~344행
- 만드는 방법: `tools/build_human_v23_gemini.py`, `build_goblin_v23.py`, `build_boss_v23.py`, `build_volcano.py`, `build_ui_icons_v23.py`, `slice-weapons.py`
- 기록: `CURRENT_STATUS.md` (12월 23일 항목들, 12월 24일 저사양 모드)
