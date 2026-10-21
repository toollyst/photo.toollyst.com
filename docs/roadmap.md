# 로드맵: 포토샵·일러스트레이터·라이트룸 기능, 기기 모델, 툴 재배분, LLM 최적화, 배포 (2026-10-08)

> **기능을 어떤 순서로 채울지 정한 로드맵입니다**(사용자와 2026-10-08). **차수(1·2·3차)와는 따로입니다**: 차수는 사용자가 이 로드맵에서 골라 정하므로 이 순서와 다를 수 있고, 어느 차수에 무엇을 넣었는지와 언제 했는지는 [releases.md](releases.md)에 적습니다. 이 문서에는 단계마다 언제 했는지를 적습니다(§1, §3의 "한 날").

desktop을 "Claude로 다루는 포토샵 + 일러스트레이터 + 라이트룸"으로 만드는 기능의 순서입니다. 전략과 원칙은 [desktop-strategy.md](desktop-strategy.md), 화면(1차·2차)은 [release-plan.md](release-plan.md), 기기에서 도는 모델은 [local-models.md](local-models.md)에 있고, 이 문서는 **엔진·편집·MCP 기능을 어떤 순서로 채울지**, 툴을 어떻게 다시 나눌지, LLM이 덜 읽고 덜 부르게 할 것, 사진 보정이 닿아야 할 수준(§2c), desktop을 공개할 때의 업데이트·코드 보호(§2d)를 정합니다. 단계가 끝나면 그 날짜를 적습니다.

## 0. 어떻게 정했나

- **컨셉: 모든 것은 손으로, AI·ML은 그것을 더 잘 쓰게**(사용자, 2026-10-19): 세 프로그램의 일은 모두 사람이 손으로 하고(더 나은 UI·UX), AI·ML은 자연어나 미세한 느낌을 우리 레이어·값으로 설정해 줍니다. 그래서 기능은 손의 화면이 있어야 끝난 것이고, 에이전트만 닿는 능력(아래 "화면은 아직")은 빈칸입니다. 아래 "화면은 따로"는 버튼을 기능마다 따로 붙이지 않고 화면을 설계해 넣는다는 뜻이지, 손을 뒤로 미룬다는 뜻이 아닙니다.
- **세 프로그램, 같은 에디터가 아님**(사용자, 2026-10-19: 피드백에서 라이트룸도 원함): 포토샵(그림을 고치고 합성), 일러스트레이터(모양을 놓고 디자인), 라이트룸(많은 사진을 고르고 같은 느낌으로 현상)의 **기능은 충실히 모두** 지원합니다. 하지만 세 에디터를 똑같이 만들지 않습니다. 같은 기능이어도 **경험(UI·UX, 그리고 에이전트와 개발자가 쓰는 DX)을 앞에 두고, 더 쉽고 더 직관적으로**, AI 시대의 방식(말로 시키고, 보고, 고르기)으로 만듭니다. 세 프로그램을 나눈 화면이나 모드를 두지 않고 하나의 작업 공간에서 하려는 일이 길을 정합니다([desktop-strategy.md](desktop-strategy.md) §2).
- **기능은 전부, 화면은 우리 것**(사용자, 2026-10-11): 포토샵과 일러스트레이터의 기능을 **모두** 만듭니다. 하지만 화면을 두 프로그램처럼(도구 막대, 메뉴, 수십 개의 패널) 만들지는 않습니다. 기능은 엔진·편집·MCP로 모두 닿게 하고, 사람의 화면은 따로 설계합니다([desktop-strategy.md](desktop-strategy.md) §2: 재료 셋, 하려는 일로 시작, 말로 시키고 보고 고르기, 한 화면에 깊이). 그래서 §2의 빈칸 표는 전부를 목표로 하고, 빠진 기능을 찾으면 표에 더합니다.
- **순서는 쓰는 사람 기준**: 전문가가 아닌 사람이 SNS·마케팅 디자인을 만들고 사진을 고치는 일. 그래서 3D·영상·인쇄 분판처럼 그 일에 거의 안 쓰이는 것은 빼지 않고 뒤로 둡니다. 사진 보정은 외주를 맡기지 않아도 될 수준까지 갑니다(§2c).
- **재료가 먼저**: 뒤 단계가 앞 단계 위에 섭니다(예: 가장자리 다듬기는 장면 모델 위에, AI 넓히기는 캔버스 크기 레이어와 채우기 모델 위에).
- **화면은 따로**: 지금처럼 기능은 엔진 → 순수 편집과 Vitest → 스키마 UI(저절로) → MCP(저절로) → 한국어 → 테스트로 들어오고, 버튼·메뉴는 화면 설계에서 붙입니다(화면은 차수마다, [releases.md](releases.md)).
- **병렬은 겹치지 않는 둘씩**: 같은 단계 안이나 옆 단계에서 파일이 겹치지 않는 둘을 워크트리로 같이 돌리고, E2E는 합친 뒤 한 번.

## 1. 한 것

| 단계 | 무엇 | 한 날 |
| --- | --- | --- |
| C0 Claude | `run` 스크립트, 짧은 도구 목록, `check`, 바뀐 것만 돌려주기, 토큰 벤치, Claude Desktop 확장(.mcpb) | 2026-10-08 |
| F1 기반 | 모양 핵심(경로로 바꾸기, 모양 합치기), 그림 조각과 굽기, 프로젝트 파일, 확대·이동, 여러 개 함께 변형 | 2026-10-08 |
| F2 맞물림 | 클리핑 마스크, 영역 선택, 글자를 모양으로, SVG 가져오기, 경로 편집 마저 | 2026-10-08 |
| F3 리터치 | 복제 도장, 힐링, 스팟, 내용 인식 채우기, 닷지·번 | 2026-10-08 |
| F3b 왜곡 | 뒤집기·기울이기·원근·워프, 픽셀 유동화 | 2026-10-08 |
| F4a PSD | PSD 열기·저장 | 2026-10-08 |
| F4 교환 | 벡터 PDF, 대지(여러 쪽)·캔버스 크기 레이어(브랜치를 main 위에 다시 만듦, §3의 1) | 2026-10-08 (대지는 2026-10-19) |
| 스타일·그라디언트 | 레이어 스타일 6종, 여러 색 그라디언트 | 2026-10-08 |
| LLM 최적화 첫 묶음 | 목록 8개, `help` 접기(`FOLDS`), 벤치 입력 토큰 기준선의 0.36배 | 2026-10-08 |

지금 있는 것, 한 줄씩:


- **레이어**: 판(레이어)·조정 레이어·레시피 그룹, 불투명도·블렌드 16종, 마스크(사각형·타원·선형·브러시·피사체·배경·클리핑·벡터·픽셀), 레이어 스타일 6종, 잠금·복제·병합·래스터화·Stamp.
- **선택**: 사각형·타원·올가미·피사체·비슷한 색·레이어 모양, 더하기·빼기·교차, 페더·반전, 마스크·채우기·지우기·복사.
- **리터치·변형**: 복제 도장·힐링·스팟·내용 인식 채우기(PatchMatch; 샘플링 영역 2026-10-21: `inpaint`의 `sampling`·`samplingStrokes`, 칠한 곳만·칠한 곳 빼고)·닷지·번·스펀지(복제 원본의 크기·뒤집기·회전 2026-10-21, 획의 `fromTransform`), 뒤집기·기울이기·원근·워프·유동화.
- **보정·필터**: 노출·밝기·대비·채도·바이브런스·색온도·틴트, 하이라이트·섀도·흰색·검정, 레벨, 곡선, HSL 혼합, 색조, LUT, 듀오톤, 필터 12종, 가우시안 흐림·틸트시프트, 샤픈, 그레인, 비네트, 글리치·하프톤·픽셀·스케치.
- **벡터**: 도형 7종, 펜과 경로 점 편집(더하기·지우기·자르기·잇기·닫기), 모양 합치기 4종, 경로로 바꾸기, 글자를 모양으로(Google 글꼴), 색·선형·방사형·여러 색 그라디언트, 점선.
- **글자**: 자유 상자·줄 바꿈 상자, 정렬·줄 간격·자간, 기기 글꼴 6종 + Google 글꼴(굵기 Thin–Black, 진짜 기울임꼴), 경로 위 글자, 세로 쓰기, 글자 휨 15종, OpenType(합자·작은 대문자·숫자·대체 글자).
- **배치**: 여러 개 함께 옮기기·크기·회전, 정렬·분포, 늘어놓기(격자·줄·원), 눈금자, 확대·이동.
- **파일**: 열기 JPEG·PNG·WebP·HEIC·SVG·PSD·`.toollyst`, 내보내기 이미지·분할 ZIP·PDF·SVG·벡터 PDF·PSD·프로젝트. 대지(여러 쪽)와 캔버스 크기: 대지별 파일·여러 쪽 PDF·SVG, `artboards`·`canvas_size` 도구, `new_canvas`의 `pages`(2026-10-19, 브랜치를 main 위에 다시 만듦).
- **에이전트**: 모든 기능을 `run`·`help`로, `check`, 제안·바로 적용, 벤치 10/10(입력 토큰 기준선의 0.36배).

## 2. 빈칸

상태: ✗ 없음, △ 일부. 단계는 §3.

### 포토샵 쪽

| 영역 | 빈칸 | 상태 | 단계 |
| --- | --- | --- | --- |
| 선택 | ~~빠른 선택 붓, 가장자리 다듬기(선택 및 마스크), 선택 고치기(확대·축소·테두리·매끄럽게), 선택 영역 넓히기·유사 영역, 색 범위(밝기 띠·피부까지), 초점 영역, 빠른 마스크(칠한 선택)~~ 됨(2026-10-19). ~~선택 저장·불러오기(알파 채널), 채널의 밝기로 선택~~ 됨(2026-10-19). ~~하늘(모델)~~ 됨(2026-10-20, 영역 모양 `sky`). ~~같은 것 선택(일러스트레이터의 Select › Same)·전역 편집~~ 됨(2026-10-20, `doc`의 `sameAs`, MCP `select`의 `same`). ~~선택 영역 변형(Transform Selection)~~ 됨(2026-10-21, 윤곽은 점을 옮기고 그 밖은 영역 모양 `moved`로 통째로, MCP `selection`의 `transform`, 화면은 아직). ~~색상 정화(Decontaminate Colors)~~ 됨(2026-10-21, 마스크 값 `maskDecontaminate`, 화면은 아직). ~~자석 올가미(Magnetic Lasso)~~ 됨(2026-10-21, 엔진 `selection/magnetic.ts`, `doc`의 `magneticLassoFlow`, MCP `select_area`의 `magnetic`, 화면은 아직) | ✓ | F7 (하늘은 M1) |
| 지우기·생성 | 모델 채우기(큰 물체), ~~바깥 넓히기~~ 됨(2026-10-20, `doc`의 `expandCanvas`: Canvas size + 그림 밖을 채우는 `inpaint`(질감 또는 지우기 모델), MCP `canvas_size`의 `fill`, 화면은 아직), 생성 채우기, 배경 바꾸기 | △ PatchMatch만 | M3·M4 |
| 보정 | ~~그라디언트 맵, 선택 색상, 색상 균형, 포스터화, 한계값, 사진 필터, 채널 혼합~~ 됨(2026-10-19, 흑백도). ~~색상 대체~~ 됨(2026-10-20, `point-color`), ~~평활화, HDR 토닝(한 장), 어두운 영역/밝은 영역의 톤 폭·반경~~ 됨(2026-10-20, `equalize`·`hdr-toning`, `tone`의 `shadowsTone`·`highlightsTone`·`radius`). ~~노출(Exposure: 스톱·오프셋·감마)~~ 됨(2026-10-21, `exposure`). ~~뉴럴 필터의 Colorize(자동 색, 초점, 채도·색 균형 셋, 색 얼룩 줄이기)~~ 됨(2026-10-21, `colorize` 레이어, 모델 항목 `colorize` = DDColor tiny; 초점은 모델 없이도 손으로, 화면은 아직). ~~뉴럴 필터의 Harmonization(배경의 색과 빛으로, 세기·밝기·채도·색 균형 셋)~~ 됨(2026-10-21, 판 위의 `harmonize` 레이어, 모델 없이 Oklab의 평균·퍼짐; 배운 모델은 아직). 색조·채도의 색 범위마다는 `mixer`(여덟 색)와 `point-color`(범위)가 같은 일 | ✓ | F8 |
| Camera Raw식 | ~~텍스처·명료도·디헤이즈~~ 됨, ~~렌즈 보정~~ 됨(2026-10-19, `lens-correction`) (노이즈 감소·키우기는 모델로 됨). ~~세부 패널: 샤픈의 세부·마스킹, 모델 없는 광도·색상 노이즈 감소(세부·대비·매끄러움)~~ 됨(2026-10-20, `filters/detail.ts`, `noise-reduction` 레이어). ~~효과 패널: 자르기 후 비네팅의 스타일(하이라이트 우선·색상 우선)과 하이라이트, 그레인의 거칠기~~ 됨(2026-10-21, `adjust/vignette.ts`, `filters/grain.ts`) | ✓ | F8·M3 |
| 흐림·필터 | ~~고급 선명 효과(Smart Sharpen: 렌즈·동작 흐림 제거와 각도, 노이즈 줄이기, 어두운·밝은 영역 페이드)~~ 됨(2026-10-21, `sharpen`의 `remove`: 그 흐림 모양으로 Richardson–Lucy, `filters/deblur.ts`). ~~동작·회전·확대·표면·렌즈 흐림, 엠보스·유화·가장자리 찾기·솔라리제이션, 구형화·핀치·돌리기·파형·잔물결·지그재그·극좌표, 중간값·먼지와 스크래치·최소·최대, 하이 패스, 조명 효과·구름·섬유·렌즈 플레어, 렌즈 교정·Upright~~ 됨(2026-10-19; 안내 Upright 2026-10-21: 그은 선으로). ~~틸트-시프트·조리개 흐림, 확산·바람·타일·윤곽선 추적, 수정화·점묘화·메조틴트·단면화·분열, 변위(Displace)·오프셋·기울임(Shear)·사용자 정의 필터(커널)~~ 됨(2026-10-19, 무작위는 자리의 해시라 미리보기와 원본이 같음). ~~필터 갤러리: 예술 효과·브러시 획·스케치 효과·텍스처·왜곡의 33가지(`gallery` 레이어, `filters/gallery.ts`)~~ 됨(2026-10-19), 나머지 14가지(색연필·프레스코·페인트 바르기·거친 파스텔·문지르기·언더페인팅·어두운 선·뿌린 선·분필과 목탄·콘테 크레용·메모지·석고·물 종이·가장자리 광선)로 포토샵의 47가지 모두 2026-10-21. ~~필드 흐림(핀마다 흐림, 사이는 거리의 역제곱으로 이어짐: 새 속성 종류 `prop.pins`)·경로 흐림(선을 따라 휘며 번짐)~~ 됨(2026-10-19). ~~돌출(Extrude: 블록·피라미드, 무작위·밝기 기준)~~ 됨(2026-10-19). ~~깊이로 렌즈 흐림~~ 됨(2026-10-20, `blur`의 `depth`: 기기의 깊이 모델). ~~고급 흐림(Smart Blur)·평균(Average)·반점 제거(Despeckle)·인터레이스 제거(De-Interlace)·NTSC 색상~~ 됨(2026-10-21, `blur`의 `smart`·`average`, `median`의 `despeckle`, `deinterlace`·`ntsc` 레이어) | ✓ | F8 |
| 그리기 | 브러시 엔진(간격·흐름·질감·압력·모양), 채우기 통, 스포이드, 패턴 도장, 기록 붓 | △ 브러시 엔진(팁·간격·흐름·불투명도·모양 동적·펜 압력·흩뿌리기·색 동적·질감·젖은 가장자리·연필·블렌드, MCP `paint`), 채우기 통(= 비슷한 색 선택 + 채우기). 스포이드는 MCP `sample`(점 10개, 1–101 px 평균, hex·RGB·HSB·Lab, 히스토그램). ~~패턴 도장~~ 됨(`Brush.pattern`). ~~그림으로 만든 브러시 끝(Define Brush Preset)·브러시 프리셋·이중 브러시·뒤집기 지터~~ 됨(2026-10-21, `brush.tip`·`dual…`·`flipXJitter`, 문서의 `library.brushes`, MCP `swatches`의 `brush`·`paint`의 `preset`, 화면은 아직). ~~노이즈, 질감의 모드 10가지·반전·밝기·대비·팁마다(깊이 지터·최소 깊이)·패턴 질감, 흩뿌리기 양쪽 축, 색의 순도~~ 됨(2026-10-21). ~~패스 획(Stroke Path, 압력 시뮬레이션)~~ 됨(2026-10-21, `doc`의 `strokePath`, MCP `paint`의 `along`, 화면은 아직). ~~사용자 모양(Define Custom Shape, 사용자 모양 도구)~~ 됨(2026-10-21, 문서의 `library.shapes`, 공유 라이브러리에도, MCP `swatches`의 `shape`, 화면은 아직). 질감은 그림에 고정이라 늘 Protect Texture. Build-up(누르고 있는 시간)은 획에 시간이 없어 흐름이 대신함. 기록 붓은 브러시 마스크가 같은 일(레이어가 비파괴) | F9 |
| 레이어 | ~~Blend If~~ 됨(2026-10-19, PSD도). ~~고급 개체의 변형·판 전체 휘기~~ 됨(2026-10-19: 판의 `placement`, 원근·워프까지; 판 위 효과 = 고급 필터, 판으로 묶기 = 고급 개체로 변환). ~~판 안의 판(중첩 그룹)~~ 됨(2026-10-19: `StepGroup.parent`, 깊이 제한 없음, 워커 재귀, PSD 그룹 안 그룹 읽고 쓰기, SVG 안쪽 그룹, MCP `move_into_layer`), ~~통과 블렌드, 불투명 마스크~~ 됨(2026-10-20, `StepGroup.passThrough`·`maskLuminance`), ~~칠 불투명도(Fill)·효과마다 블렌드·윤곽(contour)·내부 광선 소스·경계 감소·그림자 녹아웃~~ 됨(2026-10-20, `styleFill`, `style…Blend`·`…Contour`, `style/contour.ts`, PSD 읽고 쓰기, 문서 v7이 예전 효과를 표준으로), ~~획의 그라디언트·패턴 칠~~ 됨(2026-10-20, `styleStrokeFill`, 그라디언트 획은 PSD 읽고 씀, 패턴 획은 PSD에 픽셀로), ~~녹아웃(판의 얕은·깊은 녹아웃)~~ 됨(2026-10-20, `styleKnockout`, PSD 읽고 씀), ~~효과의 노이즈·광선 기법·새틴 윤곽~~ 됨(2026-10-20, `…Noise`·`…Technique`·`styleSatinContour`, PSD 읽고 씀), ~~광선의 그라디언트·지터·범위~~ 됨(2026-10-20, `…Fill`·`…ColorEnd`·`…Stops`·`…Jitter`·`…Range`; PSD는 범위만, 그라디언트는 시작 색으로), ~~레이어 구성(보임·자리·모양, 파일로 저장)~~ 됨(2026-10-19, 문서의 `comps`, MCP `comps`, `export`의 `comps`), ~~프레임(포토샵의 프레임 도구·Convert to Frame)~~ 됨(2026-10-20, `doc`의 `frames.ts`: 숨긴 모양·패스·글자로 클립한 사진, MCP `layer`의 `frame`), ~~매팅(가장자리 제거·검정·흰색 매트 제거)~~ 됨(2026-10-21, `matting` 레이어) | △ | F10 |
| 스타일 | ~~경사·엠보스, 새틴, 그라디언트 오버레이, 패턴 오버레이~~ 됨(2026-10-19, PSD 읽기·쓰기도; 패턴 오버레이는 PSD에 픽셀로). ~~그라디언트 레이어·오버레이의 각도·반사·다이아몬드~~ 됨(2026-10-20, `core/gradient-field.ts`, PSD도). ~~노이즈 그라디언트(거칠기, RGB·HSB·Lab 범위, 색 제한, 투명도 추가, 무작위화)~~ 됨(2026-10-21, 그라디언트 레이어와 그라디언트 맵의 `gradientType: 'noise'`, 레이어 스타일의 그라데이션 오버레이도(`styleGradientType`, 여러 색 `styleGradientStops`와 함께, PSD 읽기·쓰기도); 도형·경로의 칠도(`fillGradientType`, 노이즈의 256색을 그라디언트의 색으로 두어 SVG·벡터 PDF에도 벡터, MCP `help("noise")`)). ~~윤곽선(contour), 효과마다 블렌드~~ 됨(2026-10-20, 위 레이어 줄). ~~전체 조명(Use Global Light: 드롭·내부 그림자, 경사의 빛을 문서 하나로)~~ 됨(2026-10-21, `doc`의 `global-light.ts`, MCP `guides` settings의 `light`, PSD 읽기·쓰기도, 화면은 아직). 판 아닌 레이어의 스타일은 판이 맡음(글자·도형·그림은 늘 자기 판에, 조정은 조정 판에) | ✓ | F10 |
| 변형 | 퍼펫 워프, 내용 인식 크기 조절, 원근 자르기, ~~패치 도구·내용 인식 이동(옮기기·확장)~~ 됨(2026-10-20, `patch` 레이어: 마스크가 영역, 놓인 자리에 색·밝기를 맞춤, MCP `retouch`의 `patch`·`move`·`extend`, 화면은 아직), ~~응용 광각(Adaptive Wide Angle)~~ 됨(2026-10-20, `wide-angle` 레이어: 어안을 35 mm 초점 거리로 곧은 렌즈로, 그은 선(곧게·수평·수직)을 퍼펫의 이동 최소 제곱으로 펴서, 360° 파노라마의 전체 구형(2026-10-21: 그은 수직·수평 선으로 구를 돌림), `filters/wide-angle.ts`, MCP `add_layer`, 화면은 아직), ~~소실점의 원근 복제·복구·선택 영역 옮기기~~ 됨(2026-10-20, 복제 도장·복구 브러시·패치 레이어의 평면 `planeTop`·`planeBottom`: 원본이 평면을 따라 그 자리의 크기·기울기로, `retouch/plane.ts`, MCP `retouch`의 `plane`; 원근 붙여넣기는 `reshape`의 `corners`·원근 격자의 `plane`, 화면은 아직), ~~이미지 크기의 리샘플링(최단 입점·쌍선형·쌍입방·쌍입방 부드럽게·선명하게·세부 유지와 노이즈 줄이기, 자동)~~ 됨(2026-10-21, `resize` 레이어의 `smoothing`·`reduceNoise`, 엔진 `core/resample-filter.ts`, MCP `add_layer`·`set_values`, 화면은 아직) | △ `content-aware-scale`(심 카빙, 피부 보호, 양), `perspective-crop`(네 모서리를 사각형으로), `puppet`(퍼펫 워프: 핀, Rigid·Normal·Distort), `perspective-warp`(원근 뒤틀기: 평면과 옮긴 모서리, 거의 수직·수평인 가장자리 곧게; 2026-10-21, MCP `add_layer`·`reshape`의 `straighten`, 화면은 아직) | F10 |
| 얼굴·몸 | ~~적목 현상~~ 됨(2026-10-19, `red-eye`). ~~반려동물 눈(라이트룸의 Pet Eye: 빛나는 눈을 어둡게, 반사광)~~ 됨(2026-10-21, `red-eye`의 `type: 'pet'`·`catchlight`). ~~얼굴 다듬기(모양 손잡이 9개, 피부)~~ 됨(`face` 레이어, M2). ~~몸 다듬기(어깨·팔·허리·골반·다리 굵기·다리 길이)~~ 됨(2026-10-21, `body` 레이어, 모델 항목 `bodies` = MediaPipe Pose Landmarker, MCP `reshape_body`, 화면은 아직) | ✓ | M2·M3 |
| 파일·색 | TIFF 읽기·쓰기(의존성 없는 `codecs/tiff.ts`: 스트립·타일, LZW·PackBits·Deflate, 8·16비트 → 8비트), AVIF 열기·내보내기 ✓, RAW 열기 ✓(LibRaw, 아래 라이트룸 쪽). ICC 읽기·쓰기, Custom CMYK(분해·검정 생성·잉크 한도), 렌더링 의도·블랙 포인트 보정, 교정 보기·색역 경고, CMYK TIFF 쓰기·읽기 ✓(엔진 `color/`, 2026-10-20). 내보내기의 색 공간(Display P3·Adobe RGB·ProPhoto, 프로파일 넣기)·Convert to Profile ✓. PSD의 조정 레이어를 조정 레이어로 ✓(2026-10-21, `psd-adjust.ts`: 레벨·곡선·노출·명도·대비·활기·색조·채도·색상 균형·흑백·포토 필터·채널 혼합·.cube 색상 검색·반전·포스터화·한계값·그라디언트 맵·선택 색상, 불투명도·블렌드·마스크·클리핑째; 저장할 때도 마스크 없는 것은 조정 레이어로; Levels에 출력 레벨). PSD의 모양·칠 레이어를 경로·칠 레이어로, 저장할 때는 평범한 도형·경로·칠을 모양·칠 레이어로 ✓(2026-10-21, `psd-shape.ts`: 칠(색·그라디언트)·윤곽선(두께·끝·이음·정렬·점선)째). PSD의 고급 개체를 그 모서리로 변형한 판 위의 담긴 그림으로 ✓(2026-10-21, `psd-smart.ts`: PSD·PSB·PNG·JPEG·GIF·WebP; 뒤틀기는 판의 워프로, 고급 필터는 그것을 감싼 판 위의 필터 레이어로 2026-10-21(없는 필터면 픽셀); 여러 조각 메시·바깥 연결·벡터는 아직 픽셀; 저장할 때 통째로 옮긴 판은 그것을 담은 고급 개체로 ✓(2026-10-21, 워프·마스크가 있으면 픽셀)). 사람의 ICC(RGB·CMYK 프린터)를 인쇄기로 ✓(2026-10-20, 엔진 `compactPress`, MCP `color_settings`의 `profile`, 화면은 아직). ~~PDF/X-4(문서의 인쇄기를 출력 의도로, 모든 색을 sRGB ICC로, TrimBox·XMP·Info)~~ 됨(2026-10-20, `PdfFile`의 `pdfx`, MCP `export`의 `pdfx`, 화면은 아직; X-1a(분해한 그림 한 장, `writeCmykPdf`)·재단 여백(`layout.bleed` → TrimBox·BleedBox)도 됨(2026-10-20)). 16비트 파이프라인 | △ | F11 |
| 채널 | ~~알파 채널(이름 있는 선택: 저장·불러오기·합치기), 채널의 밝기로 선택, 이미지 적용(Apply Image)~~ 됨(2026-10-19, `apply-image`). ~~채널 계산(Calculations: 두 채널을 섞어 새 채널이나 선택으로, 혼합 12종·불투명도·반전)~~ 됨(2026-10-19, `calculations`, 영역 모양 `calc`). ~~채널 보기(색 채널·투명도는 회색, 선택은 빠른 마스크처럼, 저장한 채널은 흰색·검정)~~ 됨(2026-10-20, `doc`의 `channelView`, `render_photo`의 `channel`; 무대의 보기는 화면을 설계할 때), ~~PSD의 알파 채널~~ 됨 | ✓ | F10 |
| 여러 장 합치기 | 자동 정렬, 파노라마(Photomerge), HDR 병합, 초점 쌓기(Auto-Blend), 여러 장으로 사람 지우기(Stack 중앙값) | △ `stack` 레이어(Merge photos: 자동 정렬(아핀), HDR(노출 합성), 초점 쌓기, 중앙값·평균·밝게·어둡게), `panorama` 레이어(Photomerge: 원근·원통형·위치 변경·자동, 이음매 혼합과 노출 맞춤, 채워 자르기, 경계 변형·가장자리 채우기(라이트룸, 2026-10-20)), 한 문서의 레이어 자동 정렬·자동 혼합(2026-10-21, `autoAlignFlow`·`autoBlendFlow`, MCP `align`의 `content`·`blend-stack`·`blend-panorama`) | F12 |
| 자동화 | ~~작업 기록(액션)·일괄 처리~~ 됨(2026-10-20, 사용자가 고른 손 기록: Undo 단계마다 명령, 이 기기의 `toollyst:actions`, 열린 사진·Recent 작업에 재생; MCP `actions`, 화면은 아직), ~~변수·데이터 세트(표의 줄마다 한 장)~~ 됨(2026-10-20, `doc`의 `variables.ts`: 보임·글·그림 변수, 표 가져오기, 적용, 세트마다 파일; MCP `variables`, 화면은 아직), 스크립트 | ✓ 액션·`run`(스크립트) | F5a·F12 |
| 웹·측정 | ~~슬라이스·자산 내보내기~~ 됨(2026-10-20, 문서의 `layout.slices`: 상자·레이어의 상자·레이어만(에셋), 안내선에서, 배율·형식마다 파일; 재단(Trim) `trim` 레이어; MCP `slices`·`export`의 `slices`, 화면은 아직), ~~측정·개수 세기~~ 됨(2026-10-20, 엔진 `core/measure.ts`·`doc`의 `measure.ts`: 눈금자 선의 길이·각도, 수평 맞추기, 선택의 넓이·둘레·원형도·회색 값, 개수 세기 무리 `layout.counts`; MCP `measure`·`count`·`straighten`, 화면은 아직), ~~단위(px·in·cm·mm·pt·pc·%)와 해상도(내보낸 JPEG·PNG에)~~ 됨(2026-10-19, `core/units.ts`, 문서의 `layout.units`·`ppi`, MCP 길이에 단위) | △ | F6·F11 |
| 움직임 | ~~프레임 애니메이션(프레임마다 레이어 숨김·보임·이동·불투명도, 트윈, 지연, 반복; 애니메이션 GIF(한 팔레트, 디더링)·APNG로 내보내기)~~ 됨(2026-10-19, `animation` 레이어(내보내기 자리)·`prop.frames`, `doc`의 `animation.ts`, 엔진 `codecs/gif.ts`·`apng.ts`, MCP `animation`·`export`의 `gif`·`apng`, 화면은 아직). ~~영상 타임라인(레이어마다 클립·페이드, 위치·크기·회전·불투명도 키프레임, 동작 사전 설정, 그림 전체의 패닝·확대·페이드, MP4·GIF로 렌더)~~ 됨(2026-10-20, `timeline` 레이어·`prop.tracks`, `doc`의 `timeline.ts`, 에디터 `timelineFile`(WebCodecs), MCP `timeline`·`export`의 `mp4`; 비디오 파일을 클립으로(`video` 레이어, `placeVideo`, 창의 `<video>`가 순간마다 프레임, MCP `open_image`의 비디오); 오디오 트랙(`audio` 레이어, 비디오 레이어의 볼륨, `audioMix`, MP4의 AAC·Opus 트랙, MCP `open_image`의 소리); 클립 속도(`speed`, `setClipSpeed`, MCP `timeline`의 `speed`); 전환(`addTransition`: 페이드·검정·흰색·색·크로스 페이드, MCP `timeline`의 `transition`); 화면은 아직) | △ | F13 |
| 3D | 3D 레이어(포토샵도 2023년에 뺌) | ✗ | F13 |

### 일러스트레이터 쪽

| 영역 | 빈칸 | 상태 | 단계 |
| --- | --- | --- | --- |
| 획 | ~~끝·이음(한계값까지), 획 정렬(안·가운데·밖), 직접 정한 점선, 화살촉(시작·끝, 크기)~~ 됨(2026-10-19, 캔버스·SVG·벡터 PDF가 같게), ~~가변 너비(폭 프로필 5종, 폭 점)~~ 됨(2026-10-19, `widthProfile`·`widthPoints`, Outline stroke까지; 폭 도구의 화면은 아직). ~~획에 그라디언트~~ 됨(Appearance의 획, 물체를 가로질러), ~~기본 획의 그라디언트: 획 안에·획을 따라·획을 가로질러~~ 됨(2026-10-21, `strokeGradient`·`strokeGradientEnd`·`strokeGradientStops`·`strokeGradientAngle`, 엔진 `core/stroke-gradient.ts`의 띠, 캔버스·SVG·벡터 PDF가 같게, Outline stroke·모양 확장이 띠마다 경로로; 폭 프로필과 함께, 점선·안·밖 정렬은 없이), ~~점선을 모서리에 맞추기, 화살촉 크기를 끝마다~~ 됨(2026-10-20, `dashAlign`·`arrowEndSize`) | ✓ | F5 |
| 브러시 | ~~캘리그래피(타원 펜촉의 각도·둥글기·크기와 무작위 변화), 산포(크기·간격·산포·회전, 페이지나 경로 기준, 무작위), 아트(늘이기·비율 유지·안내선 사이 늘이기, 길이·폭 방향 반전, 모퉁이와 접힘 조정), 패턴(측면·바깥·안쪽 모퉁이·시작·끝 타일, 늘여서·간격을 더해 맞춤), 강모(모양 9종·길이·밀도·두께·물감 불투명도·강도), 색상화(색조·색조 및 음영·색상 이동)~~ 됨(2026-10-19, 도형·경로의 `brushType`·`brush…`; 아트워크는 다른 레이어를 id로 가리켜 고치면 따라감; 도형·경로 아트워크와 펜촉은 캔버스·SVG·벡터 PDF가 같은 벡터, 그 밖의 아트워크와 강모는 그림; 모양 확장·Outline stroke가 경로로, MCP는 `set_values`와 `help("brushes")`, 화면은 아직). ~~압력·기울기·방향·회전으로 바뀌는 변화(캘리그래피의 각도·둥글기·크기)~~ 됨(2026-10-21, 경로의 펜 기록 `brushPen`(새 속성 종류 `prop.pen`), `brushAngleBy`·`brushRoundnessBy`·`brushSizeBy`, 연필이 압력을 남김, MCP `paint`의 `pressure`), ~~아트워크의 그라디언트~~ 됨(2026-10-21, 그라디언트·패턴·자유형으로 칠한 아트워크는 그림으로 메시를 따라 휨), ~~패턴의 모퉁이 자동 만들기(자동 가운데·사이·자르기·겹치기)~~ 됨(2026-10-20, 모퉁이 타일 값의 `auto-…`) | △ | F5 |
| 경로 연산 | ~~획을 면으로(Outline stroke), 경로 띄우기(Offset), 단순하게·매끄럽게, 패스파인더 나머지(나누기·자르기·합치기·잘라내기·뒤 빼기·윤곽), 점 종류 바꾸기(부드러운·모서리)~~ 됨(2026-10-19, 화면은 아직: 에디터 함수와 MCP `path_ops`·`combine_shapes`·`edit_path`). ~~라이브 셰이프(사각형의 모서리마다 반경, 모서리 모양: 둥글게·안쪽으로·모따기, 다각형·별의 둥근 모서리, 타원의 파이, 다각형 100변까지)~~ 됨(2026-10-21, 도형의 `corners`·`radius…`·`cornerType`·`pieStart`·`pieEnd`, 문서 v10, MCP `help("corners")`). ~~컴파운드 패스 만들기·풀기~~ 됨(2026-10-21, `doc`의 `makeCompoundPath`·`releaseCompoundPath`, MCP `combine_shapes`의 `compound`·`path_ops`의 `release`) | ✓ | F5 |
| 칠 | ~~여러 칠·획 쌓기(Appearance: 칠·획마다 색·선형·방사형 그라디언트, 불투명도, 블렌드, 이동, 원래 것 위·뒤; 획은 두께·자리·점선·끝·이음·폭 프로필)~~ 됨(2026-10-19, 도형·경로·글자의 `appearance`, 캔버스·SVG·벡터 PDF가 같게, 화면은 아직: `doc`의 `editAppearance`, 에디터 `changeAppearance`, 에이전트는 `set_values`). ~~메시 그라데이션(Gradient Mesh)~~ 됨(2026-10-19, `gradient-mesh` 레이어, `path_ops`의 `mesh`, 화면은 아직). ~~도형의 패턴 칠(패턴 견본)~~ 됨(2026-10-20, 도형·경로의 `fillStyle: 'pattern'`과 `fillPattern…`, 벡터 파일에는 그림, 에이전트는 `set_values`와 `help("patterns")`, 화면은 아직). ~~패턴 만들기(아트워크로 견본, 격자·벽돌·육각, 간격)~~ 됨(2026-10-20, `makePattern`·`fillWithPattern`, `swatches`의 `kind: "pattern"`, 화면은 아직). ~~방사형 가운데·초점~~ 됨(2026-10-20, `fillCenterX`·`fillRadius`·`fillFocusX` …), ~~자유형 그라디언트~~ 됨(2026-10-20, `fillStyle: 'freeform'`·`fillPoints`: 점 모드, 선 모드(같은 `line`)도 2026-10-20), ~~그림 패턴의 칠~~ 됨(그림 레이어를 Make Pattern의 아트워크로: `fillPattern: 'art'`, 2026-10-20 시험; 2026-10-21부터 레이어 없이 그림 에셋 그대로 `fillPattern: 'image'`), 패턴 편집 모드(견본 판을 그 자리에서 고치는 화면), ~~항목마다의 효과(경로 이동·거칠게 등)~~ 됨(2026-10-20, 항목의 `effects`, 도형·경로; 글자는 2026-10-21에 글자의 윤곽으로) | △ 패턴 칠 레이어(`pattern`)·패턴 정의(`define_pattern`) | F5 |
| 글자 | ~~굵기 9단계(Thin–Black, 패밀리에 없으면 가장 가까운 것)와 진짜 기울임꼴(없으면 기울임), SVG·PSD에서 그대로~~ 됨(2026-10-21, 글자의 `weight`·`italic`). ~~경로 위 글자(시작·정렬·뒤집기·기준선 이동·패스 효과 5종), 세로 쓰기(한중일은 세우고 라틴은 눕힘·세우기), 글자 휨(포토샵 15종·구부리기·가로·세로 왜곡·축), OpenType(합자 끄기·임의 합자, 작은 대문자, 숫자 모양, 스타일 대체·스워시·세트 1–5; Google 글꼴)~~ 됨(2026-10-19, 화면은 아직: 값은 `add_layer`·`set_values`, 경로에 올리기는 `layer`의 `on_path`·기능 `text-on-path`). ~~한 글자 상자 안 여러 스타일(범위: 문자 설정, 단락 설정, 양쪽 정렬, 밑줄·취소선·첨자)~~ 됨(2026-10-19, `runs`, MCP `text_style`, 화면은 아직). ~~이름 있는 문자·단락 스타일과 전역 견본(바꾸면 따라감, 재정의는 그대로)~~ 됨(2026-10-19, 문서의 `library`, MCP `swatches`, 화면은 아직). ~~영역 문자(모양 안에 흐르는 글), 이어지는 글 상자, 넘친 글 알림~~ 됨(2026-10-20, 글자의 `areaPath`·`frames`(새 속성 종류 `prop.placements`), `doc`의 `putTextInShape`·`threadText`·`unthreadText`, MCP `layer`의 `in_shape`·`thread`·`unthread`, `check`의 `overset`, 화면은 아직), ~~개체를 피해 흐르는 글(텍스트 감싸기)~~ 됨(2026-10-20, 내용 레이어의 `textWrap`, 글자의 `wrapAround`를 문서가 채움, MCP `layer`의 `wrap`·`unwrap`, 화면은 아직), ~~세로 쓰기의 영역·이어짐~~ 됨(2026-10-20, `flowSlots`의 `vertical`), ~~세로 쓰기의 문장부호 세로 모양(`vert`)·가로 짜기~~ 됨(2026-10-20, 세로 표시 형태, `acrossDigits`), 기기 글꼴 윤곽(사람의 글꼴 파일은 됨: 2026-10-20, 사진이 가진 `a:<id>` 글꼴, 윤곽·OpenType·벡터까지 Google 글꼴과 같게, MCP `open_image`의 `font/*`, 화면은 아직), ~~설치된 글꼴~~ 됨(2026-10-20, 글자에는 `l:<PostScript 이름>`만, 그릴 때 기기에서 읽음: 플랫폼 `LocalFonts`, .ttc·Apple cmap도, MCP `installed_fonts`, 화면은 아직), ~~기기 글꼴(Sans·Serif …)의 윤곽~~ 됨(2026-10-20, 그 스택이 그리는 설치된 글꼴을 재서 찾음 `deviceFace`; Mac의 SF처럼 기기가 내놓지 않는 글꼴은 그림) ~~문자 회전(Touch Type의 돌리기)~~ 됨(2026-10-21, 범위 스타일의 `rotation`, MCP `text_style`, 화면은 아직)., ~~글자 범위마다 OpenType과 글리프 패널의 대체 모양~~ 됨(2026-10-21, 범위의 `ligatures`·`figures`·`alternates`·`alternate`, `glyphAlternates`, MCP `text_style`, 화면은 아직), ~~하이픈 넣기(언어 6개, 최소 글자·앞뒤 글자·연속 한도·영역·대문자)와 균등 배치(단어·글자 간격, 글리프 비율의 최소·원하는·최대)~~ 됨(2026-10-21, 문단 설정, 엔진 `core/hyphenate.ts`·`justifiedSpacing`, MCP `set_values`·`text_style`, 화면은 아직), ~~가변 글꼴(축과 명명된 인스턴스, 글자 전체·범위마다)~~ 됨(2026-10-21, 글자·범위의 `variations`, 글꼴 파일·설치된 글꼴의 gvar·CFF2·HVAR를 opentype.js로 읽어 윤곽으로; Google 글꼴은 굵기마다의 파일이라 변하지 않음, MCP `font_axes`, 화면은 아직) | △ | F5 |
| 재사용 | ~~심볼(한 곳 고치면 모두)~~ 됨(2026-10-19, `instance`: 포토샵의 연결된 고급 개체도), ~~동적 심볼(인스턴스마다 부분의 칠·획·불투명도·모양새)~~ 됨(2026-10-21, 인스턴스의 `overrides`, `doc`의 `overrideInstance`·`resetInstance`, MCP `set_values`, 화면은 아직), ~~전역 색 견본, 글자·문단 스타일~~ 됨(2026-10-19, 문서의 `library`, MCP `swatches`), ~~견본 파일 주고받기(.ase 읽기·쓰기, .aco 읽기)~~ 됨(2026-10-19), ~~라이브러리(문서 사이)~~ 됨(2026-10-20, 기기의 `toollyst:library`, MCP `libraries`) | ✓ | F6 |
| 배치 | ~~안내선·격자, 스마트 가이드(다른 것의 가장자리·가운데·같은 간격에 붙기)~~ 됨(2026-10-19, 문서의 `layout`, `core/snap.ts`, 무대의 끌기가 붙고 선을 보임, MCP `guides`; 안내선을 끌어 만드는 화면은 아직). ~~기준 개체·캔버스에 정렬, 간격을 정한 분포, 가장자리·가운데로 분포, 개별 변형(무작위까지), 다시 변형(사본에도)~~ 됨(2026-10-20, `alignSteps`의 `to`·`spacing`, `transformEach`·`transformAgain`, MCP `align`·`transform`의 `each`, 화면은 아직) | △ | F6 |
| 만들기 | ~~셰이프 빌더~~ 됨(`shape_builder`: 겹친 곳으로 나눈 뒤 획이 지나는 곳을 합치고 누른 곳을 지움), ~~블렌드(모양 사이 단계)~~ 됨(`blend`, 정한 단계 수), ~~라이브 블렌드(끝을 고치면 따라감, 매끄러운 색상·단계·거리 간격, 스파인 바꾸기·방향·뒤집기, 해제·확장)~~ 됨(2026-10-21, 문서의 `layout.blends`, `settle`의 `withLiveBlends`, MCP `blend`의 `live`, 화면은 아직), ~~패스 위 개체(경로를 따라 고르게, 경로를 고치면 따라감)~~ 됨(2026-10-21, 문서의 `layout.onPath`, `settle`의 `withObjectsOnPath`, MCP `arrange`의 `how: "path"`, 화면은 아직), ~~블롭 브러시·연필(그린 것을 경로로)~~ 됨(2026-10-20, `freehand.ts`: 연필·물방울 브러시·모양 지우개, MCP `paint`의 `vector`), ~~곡률 도구(누른 점을 지나는 매끄러운 패스, 두 번 누르면 모퉁이)~~ 됨(2026-10-21, `core/curvature.ts`, `curvatureFlow`, MCP `paint`의 `vector: "curvature"`), ~~패스 지우개·매끄럽게 도구·연결 도구~~ 됨(2026-10-21, `core/path-tools.ts`, `doc`의 `erasePaths`·`smoothPaths`·`joinAlong`, MCP `paint`의 `path_erase`·`smooth`·`join`), ~~셰이퍼(대충 그린 것을 도형으로)~~ 됨(2026-10-21, 엔진 `core/shaper.ts`의 `recognizeShape`, `doc`의 `shaperFlow`, `paint`의 `vector: "shaper"`; 도형이 아닌 낙서는 2026-10-21부터 그 자리를 뚫거나 지나간 조각을 합침: 엔진 `shaperScribble`), ~~호·나선·사각형 격자·극좌표 격자 도구~~ 됨(2026-10-21, 엔진 `core/line-tools.ts`, `doc`의 `drawLines`, MCP `paint`의 `vector`(`arc`·`spiral`·`grid`·`polar_grid`)와 `lines`, 화면은 아직), ~~유동화 도구(뒤틀기·돌리기·오목·볼록·조개·수정화·주름)~~ 됨(2026-10-21, 엔진 `core/vector-liquify.ts`, `doc`의 `liquifyPaths`, MCP `paint`의 `liquify`, 화면은 아직), ~~이미지 추적(벡터화)~~ 됨(`trace`), ~~칼(그은 선으로 모양 자르기)~~ 됨(2026-10-20, `shape_builder`의 `knife`, 기능 `knife`), ~~엮기(Intertwine)~~ 됨(2026-10-20, `shape_builder`의 `intertwine`, 아래 것의 인스턴스를 그 겹친 조각으로 마스크) | △ | F9·F11 |
| 교환 | ~~PDF 가져오기(벡터·글자·그림을 레이어로)~~ 됨(2026-10-20, 쪽마다 사진 하나, pdf.js의 SVG → `openSvg`; 2026-10-21 PDF 호환 `.ai`도), ~~SVG 가져오기 마저(마스크·필터·패턴)~~ 됨(2026-10-20: 마스크는 숨긴 판의 밝기 클립, 패턴은 아트워크 견본, 필터는 흐림과 드롭·내부 그림자, 2026-10-21 색 바꾸기(CSS 색 함수·`feColorMatrix` → 채널 혼합, 선형 빛의 행렬은 선형 빛에서 섞는 채널 혼합); 2026-10-21 전달 함수(`feComponentTransfer` → 색 표), 그림자의 퍼짐(`feMorphology`), 단색 칠(`feFlood` + `feComposite in` → 색상 오버레이); 그 밖의 필터 효과(빛·변위·난류)는 아직), ~~대지마다 여러 크기 한 번에 내보내기(Export for Screens: 배율·형식·접미사, iOS·Android·웹 세트)~~ 됨(2026-10-20, 내보내기 설정의 `screens`, MCP `export_photos`의 `screens`, 화면은 아직), ~~GIF·PNG-8 내보내기(웹용 저장: 색 수·디더링)와 GIF 열기~~ 됨(2026-10-21, `encode` 레이어의 `image/gif`·`png8`·`colors`·`dither`, MCP `add_layer`·`set_values`) | △ | F11 |
| 왜곡·효과 | ~~엔벨로프 왜곡(스타일로·메시로, 벡터 그대로), 벡터 효과(경로 이동·거칠게·지그재그·오목과 볼록·비틀기·둥근 모서리·변형과 복사본), 모양 확장~~ 됨(2026-10-19, 도형·경로의 `effects`·`warp`·`warpMesh`, 글자는 스타일로; 캔버스·SVG·벡터 PDF·Outline stroke가 같게, Expand는 `doc`의 `expandAppearance`·MCP `path_ops`의 `expand`, 화면은 아직). ~~글자의 메시 둘러싸기, 원근 격자(1·2·3점, 면에 붙이기·떼기)~~ 됨(2026-10-20, `layout.perspective`·`attachToPlane`, 원근 둘러싸기 `warp: 'perspective'`, MCP `guides`의 `perspective`·`reshape`의 `plane`, 화면은 아직). ~~벡터 퍼펫 뒤틀기(핀으로 도형·패스를 함께, 벡터 그대로)~~ 됨(2026-10-20, 둘러싸기 `warp: 'puppet'`·`warpPins`, `doc`의 `puppetWarp`, MCP `reshape`의 `pins`, 화면은 아직), ~~둘러싸기를 다른 모양으로(Make with Top Object), 효과가 획까지 휘는 것(Distort Appearance)~~ 됨(2026-10-20, `warp: 'object'`(윤곽의 네 변 사이 Coons 패치, 여럿이 한 둘러싸기로 `warpWithin`)·`warpAppearance`(획을 펴진 선에서 윤곽으로 만든 뒤 휨, Expand Appearance도), MCP `combine_shapes`의 `envelope`), ~~그래픽 스타일~~ 됨(2026-10-20, `library.graphicStyles`: 따르고 다시 정의, MCP `swatches`의 `graphic`), ~~글자의 라이브 효과~~ 됨(2026-10-20, 글자의 `effects`를 글자 윤곽에, 캔버스·SVG·벡터 PDF가 같게, Convert to path가 가져감; 기기 글꼴은 아직) ~~Live Corners(모퉁이마다 둥글게·안으로 둥글게·모따기)~~ 됨(2026-10-21, 둥근 모서리 효과의 `corner`·`at`, 도형·경로 모두, 캔버스·SVG·벡터 PDF가 같게, 화면의 모퉁이 위젯은 아직). ~~흔들기(Tweak), 자유 왜곡(Free Distort), 낙서(Scribble), 모양으로 변환(Convert to Shape)~~ 됨(2026-10-21, `effects`의 `tweak`·`free-distort`·`scribble`·`shape`, 캔버스·SVG·벡터 PDF·모양 확장이 같게, 글자에도, 화면은 아직). | △ | F5·F6 |
| 색 다루기 | ~~라이브 페인트(겹친 칸마다 칠: 면 채우기, 가장자리 선·숨기기, 간격 닫기, 확장, 풀기)~~ 됨(2026-10-20, `live-paint` 레이어, 캔버스·SVG·벡터 PDF가 같게, MCP `combine_shapes`의 `live_paint`·`path_ops`의 `paint_face`·`paint_edge`·`expand`·`release`, 화면은 아직), ~~다시 칠하기(Recolor: 색을 다른 색으로·색조 돌리기), 반복(방사·격자·거울)~~ 됨(`recolor`, `repeat`) | △ | F6·F9 |
| 그 밖 | ~~색상 안내(조화 규칙 8가지, 색조·음영·따뜻·차가움·선명·탁함 변형)와 색상 그룹~~ 됨(2026-10-20, `harmonyColors`·`colorVariations`, `addHarmony`, 견본의 `group`, MCP `swatches`의 `harmony`, 화면은 아직), ~~치수 도구(선형: 정렬·가로·세로와 보조선, 각도, 반지름·지름; 끝 모양, 단위·해상도·축척·소수 자릿수)~~ 됨(2026-10-20, `dimension` 레이어: 캔버스·SVG·벡터 PDF가 같은 벡터, 글자는 글꼴의 윤곽, MCP는 `add_layer`·`set_values`, 화면은 아직), ~~그래프(세로 막대·누적 세로 막대·가로 막대·누적 가로 막대·선·영역·산포·파이·레이더, 데이터 표, 값 축 자동·직접, 범례, 값·접두사·접미사, 막대·묶음 너비, 데이터 점 표시·연결, 파이 정렬·조각 안 이름)~~ 됨(2026-10-20, `graph` 레이어: 데이터는 표 글(CSV·TSV), 캔버스·SVG·벡터 PDF가 같은 벡터, 글자는 Google 글꼴의 윤곽, MCP는 `add_layer`·`set_values`, 화면은 아직), ~~심볼 뿌리기와 심볼 도구(이동·모으기·크기·회전·얼룩·투명·지우기)~~ 됨(2026-10-20, `symbols` 레이어: 사본마다 자리·크기·회전·불투명도·물들임, 벡터 그대로; `doc`의 `sprayLayerSymbols`·`applySymbolism`, MCP `paint`의 `symbols`, 화면은 아직), ~~3D·재질(평면·돌출·회전·부풀리기, X·Y·Z 회전, 원근, 빛·주변광·하이라이트·그늘 색)~~ 됨(2026-10-20, 도형·경로의 `threeD` 값: 면마다 빛을 받은 색의 다각형이라 캔버스·SVG·벡터 PDF가 같음, `doc`의 `setThreeD`, MCP `set_values`와 `help("3d")`; ~~면을 경로로 확장~~ 됨(2026-10-20, 모양 확장이 면마다 그 색의 경로로, 1200면까지), ~~부풀리기~~ 됨(2026-10-20, `threeD: 'inflate'`: 볼륨·양쪽, 칸마다 면), ~~돌출의 비틀기·가늘게~~ 됨(2026-10-20, `threeDTwist`·`threeDTaper`), ~~경사(Bevel: 클래식·둥글게·오목·계단, 양쪽)~~ 됨(2026-10-20, `threeDBevel…`), ~~아트 매핑(Map Art: 다른 레이어를 앞면에, 크기·자리)~~ 됨(2026-10-20, `threeDArt…`, 앞면 윤곽으로 자름; ~~확장에 아트~~ 됨(2026-10-20, 앞면 윤곽의 벡터 마스크로), ~~회전체 옆면에 아트(병의 라벨)~~ 됨(2026-10-20, 펼친 옆면에 눈을 향한 곳을 가운데로)), 화면은 아직) | △ | F12·F13 |

### 라이트룸 쪽 (2026-10-19)

라이트룸의 현상(Develop) 값은 대부분 있습니다: 노출·대비·하이라이트·섀도·흰색·검정·색온도·틴트·바이브런스·채도, 곡선, HSL 혼합, LUT, 화이트 밸런스, 자동 보정, 샤픈, 노이즈 감소(모델), 키우기(모델), 비네트·그레인, 피사체·배경·선형·브러시 마스크, 기준 사진에 맞추기(Match Color), 레시피(= 프리셋)와 모든 사진에 복사. 빈 곳은 **많은 사진을 다루는 쪽**입니다.

| 영역 | 빈칸 | 상태 | 단계 |
| --- | --- | --- | --- |
| 모아 보기·고르기 | 폴더·여러 장을 한 번에 들여와 격자로 보기, 별점·깃발(고름·버림)·색 라벨, 나란히 비교하며 고르기(Survey·Compare), 비슷한 사진 묶기 | △ 홈의 Recent(편집한 것만). ~~여러 장을 한 번에 들여오기(프리셋·메타데이터·중복 빼기), 폴더째(하위 폴더까지)~~ 됨(2026-10-21, `importPhotos`·`importFolder`, 플랫폼 `pickFolder`, MCP `import_photos`·desktop `import_folder`; 화면은 아직). ~~별점·깃발·색 라벨~~ 됨(2026-10-19, 기능·MCP `set_metadata`, 화면은 아직), ~~비슷한 사진 묶기(스택: 손으로·찍은 시각으로, 맨 위로, 펼치기·접기)~~ 됨(2026-10-20, `doc`의 `stacks.ts`, MCP `stacks`, 화면은 아직) | F14 |
| 정리·찾기 | 모음·스마트 모음, 키워드, 메타데이터(EXIF·IPTC 보기·고치기), 얼굴로 찾기, 지도 | △ ~~모음·스마트 모음, 키워드, EXIF·IPTC·XMP 읽기, 제목·캡션·만든 이·저작권 고치기(우리 설정에, 내보낸 JPEG·PNG에는 XMP로)~~ 됨(2026-10-19, `doc`의 `library.ts`, MCP `get_metadata`·`list_collections`·`collection`·`list_recent`의 `filter`, 화면은 아직). ~~지도의 일(사진의 자리를 손으로, 장소 가까이 찾기·저장한 장소(스마트 모음), GPX 트랙로그로 자동 태그)~~ 됨(2026-10-20, `PhotoInfo.location`, 필터의 `near`·`located`, `doc`의 `geotag.ts`, MCP `geotag`; 지도 화면과 지명은 아직). ~~얼굴로 찾기(People: 기기의 모델이 얼굴을 찾고, 닮은 얼굴끼리 묶고, 한 번 붙인 이름을 다른 사진에 제안, 누가 있는지로 찾기)~~ 됨(2026-10-20, 모델 항목 `identity`(SFace), `doc`의 `people.ts`, MCP `people`·`list_recent` 필터의 `people`, 화면은 아직). ~~골라내기 도움(Assisted Culling: 감은 눈, 흐린 초점)~~ 됨(2026-10-21, 얼굴 모델의 점과 가장자리 흐림, `doc`의 `culling.ts`, MCP `cull`, 화면은 아직). ~~찍은 시각 고치기(Edit Capture Time: 정한 시각으로·분만큼 옮기기·파일의 것으로)~~ 됨(2026-10-21, `PhotoInfo.taken`·`captureTimes`, MCP `set_metadata`의 `taken`, 화면은 아직) | F14 (얼굴·장면은 M1) |
| 현상 마저 | ~~텍스처·명료도·디헤이즈, 색 그레이딩, 렌즈 보정(왜곡·주변부 감광·색수차), Upright(수평·원근 세우기)~~ 됨(2026-10-19, `lens-correction`), ~~카메라 보정(어두운 영역 색조, 원색마다 색조·채도)~~ 됨(2026-10-19, `calibration`). 클리핑은 `sample`의 히스토그램이 숫자로(화면의 경고는 아직). ~~프로필(표준·비비드·인물·풍경·뉴트럴·흑백, 양 0–200: 우리 것, 코드로 만든 색 표를 슬라이더 앞에)~~ 됨(2026-10-19, Adjust의 `profile`·`profileAmount`, 동기화의 `profile` 부분, 화면은 아직). ~~영역 톤 곡선(하이라이트·밝은 톤·어두운 톤·섀도와 세 경계), 포인트 색상(고른 색 하나의 색조·채도·밝기, 범위)~~ 됨(2026-10-20, `curve`의 영역 값, `point-color` 레이어; 포토샵의 색상 대체도 이것) | △ | F8 |
| 마스크 마저 | ~~하늘·사람(얼굴·피부·눈·입술·옷)·물체, 깊이 범위~~ 됨(2026-10-20, 영역 모양 `sky`·`people`·`object`·`depth`: 선택과 살아 있는 마스크 둘 다, 기기의 모델 항목 `sky`(skyseg U²-Net, MIT)·`people`(MediaPipe 셀피 다중 분류 + 얼굴 점, Apache-2.0)·`objects`(SAM 2.1 tiny, Apache-2.0)·`depth`(Depth Anything V2 small, Apache-2.0), 기능 `select-sky`·`select-people`·`select-object`·`depth-range`, MCP `select_area`·`get_scene`의 `people`, 화면은 아직; 서로 닿은 사람은 얼굴로 나눔). ~~범위(색·밝기), 방사형 그라디언트, 마스크끼리 더하기·빼기·교차(살아 있는 마스크)~~ 됨(2026-10-20, 마스크 `area`·`maskSelection`, 영역 모양 `linear`·`radial`, MCP `select_area`의 `mask`, 화면은 아직) | △ 피사체·배경·선형·브러시·타원 | M1·F7 |
| 여러 장 맞추기 | 설정 복사·붙여넣기를 사람이(골라서), 동기화(한 장을 고치면 고른 모두), 노출 맞추기, 사진마다 다시 재는 동기화(마스크·자동 값) | △ ~~고른 부분만 고른 사진에 동기화(사진마다 Undo 하나)~~ 됨(2026-10-19, `doc`의 `syncSettings`, 기능 `sync-settings`, MCP `copy_to_all_photos`의 `to`·`only`, 화면은 아직), Match Color. ~~노출 맞추기(Match Total Exposures: 그린 사진의 밝기를 선형 빛으로 재서 Adjust의 노출을, 사진마다 Undo 하나)~~ 됨(2026-10-19, `doc`의 `matchExposureFlow`, 에디터 `matchTotalExposures`, MCP `copy_to_all_photos`의 `action: "match_exposures"`, 화면은 아직), ~~자동 동기화(Auto Sync: 켜 두면 한 장의 설정 변경을 값 그대로 고른 사진에, 레이어는 빼고)~~ 됨(2026-10-19, `doc`의 `carriedChanges`·`carryChanges`, 에디터 `setAutoSync`, MCP `auto_sync_on`·`auto_sync_off`, 화면은 아직). ~~사진마다 다시 재는 자동 값(Auto: 화이트 밸런스·톤을 사진마다 재서)~~ 됨(2026-10-20, `doc`의 `autoSettingsFlow`, 엔진 `core/auto-settings.ts`, MCP `copy_to_all_photos`의 `action: "auto"`, 화면은 아직; 마스크는 살아 있는 마스크라 원래 사진마다). ~~현상 사전 설정(사람의 것: 고른 부분을 이름으로 기기에, 열린 사진·Recent의 작업에, 양 0–200)~~ 됨(2026-10-21, `doc`의 `develop-presets.ts`, 설정 `toollyst:develop-presets`, MCP `copy_to_all_photos`의 `save_preset`·`apply_preset`, 화면은 아직) | F14 |
| 기록 | 스냅샷(이름 있는 순간), 가상 사본(같은 원본, 다른 현상), 전후 비교 | △ ~~스냅샷, 가상 사본~~ 됨(2026-10-19, `doc`의 `snapshot.ts`, MCP `snapshots`·`virtual_copy`, 화면은 아직), Undo, 비교 보기 | F14 |
| RAW·합치기 | RAW 현상, HDR·파노라마 병합 | △ HDR(`stack`)·파노라마(`panorama`), ~~RAW 열기~~ 됨(2026-10-19, LibRaw WASM: 카메라 화이트 밸런스, 선형 16비트 → 엔진 `developRaw`(자동 노출, 하이라이트 굴림)로 8비트; 실제 Sony ARW로 Chromium·WebKit에서 교차 출처 격리 없이 확인, Firefox는 확인 안 함; 못 열면 안내). ~~노출·하이라이트·화이트 밸런스를 RAW에서 다시~~ 됨(2026-10-20, `raw` 레이어(Camera RAW): 선형 16비트 카메라 데이터 에셋에서 다시 현상, MCP `add_layer`의 `layer:raw`, 화면은 아직). 그 뒤 레이어들까지 16비트로는 아직 | F8·F12 |
| 내보내기 | ~~내보내기 프리셋, 여러 장 한 번에(파일 이름 규칙·크기·워터마크)~~ 됨(2026-10-20, `doc`의 `ExportSettings`·`exportSteps`: 크기 6가지·단위·출력 선명하게·메타데이터·글자·그림 워터마크, 프리셋, MCP `export_photos`·`export_presets`, 화면은 아직), ~~인쇄(격자·사진 패키지·직접 정한 칸, 테두리·캡션·플레이트·쪽 번호·재단선·인쇄 선명하게, PDF·JPEG 파일로)~~ 됨(2026-10-20, `doc`의 `print.ts`, 에디터 `printPhotos`, MCP `print_photos`, 화면은 아직; ~~인쇄 조정(밝기·대비, 사진에만)~~ 됨(2026-10-21, `PrintSettings.adjust`)), ~~슬라이드쇼(맞춤·채움, 테두리, 뒤 사진, 글 템플릿, 제목 슬라이드, 페이드, MP4 비디오·PDF)~~ 됨(2026-10-20, `doc`의 `slideshow.ts`, 엔진 `writeMp4`, 에디터 `slideshowPhotos`, MCP `slideshow_photos`, 화면은 아직; ~~음악·음악에 맞추기~~ 됨(2026-10-21, `musicVolume`·`fitToMusic`, MCP의 `music`)), ~~책(Blurb 크기·직접, 표지와 제목, 쪽 레이아웃 차례로, 캡션, 쪽 번호, PDF·JPEG)~~ 됨(2026-10-20, `doc`의 `book.ts`, 에디터 `bookPhotos`, MCP `book_photos`, 화면은 아직; ~~펼침면·쪽 글·배경 그래픽~~ 됨(2026-10-21, 레이아웃 `spread`, `texts`, `backdrop`)), ~~웹 갤러리(썸네일 격자·사진마다 페이지·캡션·색·글꼴, 스크립트 없는 사이트를 ZIP으로)~~ 됨(2026-10-20, `doc`의 `web-gallery.ts`, 에디터 `galleryPhotos`, MCP `web_gallery`, 화면은 아직; 올리기(FTP)는 서버가 없어 하지 않음) | △ Save for, ZIP(화면 없음), 워터마크 | F5a·F13 |

## 2a. "툴"이라는 말 (사용자, 2026-10-08)

툴은 이제 따로 있을 이유가 거의 없습니다. 73개 중 52개는 엔진 레이어 하나에 값을 넣고 칸 몇 개를 고른 것이라 수동 레이어 + 프리셋과 같고, 툴·레시피·준비된 레이어가 모두 "이름 있는 출발점"입니다. 또 "툴"은 캔버스 도구(브러시·펜), MCP 도구와 말이 겹칩니다. 그래서 작동하는 자리대로 셋으로 나눕니다.

| 무엇 | 지금의 툴 | 어디에 남나 |
| --- | --- | --- |
| 레이어 프리셋(룩) | layer 자리 42개(film, blur, add-text …), 레시피, 준비된 레이어 | 레이어. 여러 레이어면 이름 하나의 그룹(Strength) |
| 캔버스 프리셋 | canvas 자리 13개(resize, crop, social-media-size, passport-photo, rotate, collage …) | 문서의 캔버스 설정(Output의 Canvas), 레이어 목록 밖 |
| 내보내기 프리셋 | export 자리 18개(convert, png-to-jpg, compress-to-100kb, image-to-pdf, remove-metadata …)와 분할(carousel-splitter, grid-split) | 저장할 때 고름(1차 15 내보내기, Export의 크기 `SAVE_FOR`와 같은 길). 문서에는 마지막 설정만 |

- 말(화면의 이름)과 데이터(카탈로그 하나, migration, MCP 통합)를 모두 F5a에서, F5와 같이 합니다(§3).

## 2b. LLM 최적화

벤치([bench/README.md](bench/README.md))의 다음 지렛대입니다. 지금 10/10, 입력 토큰 472k(기준선의 0.36배)이고, 남은 큰 몫은 거의 모든 작업이 `run` 전에 부르는 `help` 2–3번(글자·도형·`newCanvas` 페이지)입니다.

- **부르는 길 하나로**: F5a에서 `add_tool`·`apply_recipe`·`add_ready_made`를 프리셋 하나의 적용으로 합치면 찾아볼 페이지와 메서드가 줄어듭니다.
- **처음 읽는 것**: 글자·도형·채우기의 자주 쓰는 값을 `DIRECTOR_INSTRUCTIONS`(1.5 KB 미만)나 `run`의 설명에 한 줄로, `help`는 여러 주제를 한 번에 받게.
- **페이지 줄이기**: 마스크·스타일처럼 레이어마다 되풀이되는 값을 더 접고(`FOLDS`), 새로 더하는 속성도 같은 규칙(§4의 3).
- **결과 줄이기**: 편집 결과는 이미 바뀐 것만(diff). 새 도구도 `tokens.test.ts`의 상한 안에서.
- **재기**: 단계마다 벤치 작업 하나를 더하고 2–3번 재서 합계를 봄. 작업 하나는 실행마다 2배까지 흔들립니다.
- 기기 모델([local-models.md](local-models.md))이 `get_scene`·대상 문법으로 "하늘만", "왼쪽 사람" 같은 말을 한 호출로 바꾸는 것도 같은 목적입니다(M1).

## 2c. 사진 보정·합성의 수준 (사용자, 2026-10-08, 2026-10-10)

사진 보정과 합성이 닿아야 할 **수준**입니다. 예는 둘입니다: 결혼식 사진(드레스 정리, 얼굴 보정, 하늘 색, 구름 넣기)을 따로 외주 맡기지 않아도 될 만큼(2026-10-08), 그리고 인스타그램·유튜브에서 크게 느는 계정들이 포토샵의 작업 묶음(액션·프리셋)으로 하는 인물 합성, 곧 찍은 인물에 새 배경을 입히고 보정하는 것(2026-10-10). 예는 수준을 재는 것이고, 그것을 위한 기능이나 단계를 따로 두지 않습니다. 그 수준에 모자란 능력은 아래처럼 이미 있는 단계에 넣습니다.

| 모자란 능력 | 지금 | 넣을 단계 |
| --- | --- | --- |
| 결은 남기고 톤만 고르게(주파수 분리): 피부, 옷 주름 | 흐림뿐이라 결이 사라짐 | F8: 레이어 하나(반경·강도), `core/box-blur.ts`와 `retouch/`의 순수 함수 |
| 얼굴 부분(눈·이·입술·피부)·하늘·옷처럼 이름으로 고른 곳만 보정 | 손으로 브러시 마스크 | M1: 대상 마스크(`scene`)에 기존 보정을 얹는 레시피 몇 개(새 엔진 없음). Sky Pop도 위쪽 선형 마스크 대신 하늘 대상으로 |
| 하늘 바꾸기·구름 넣기 | ✓ 하늘 바꾸기(2026-10-20): 열린 다른 사진을 하늘로, 레이어 그대로(`doc`의 `replaceSky`, MCP `replace_sky`). 전경 조정(2026-10-21): 하늘 마스크 하나를 모두가 클립, 가장자리의 예전 하늘 색 빼기(Edge Lighting, `decontaminate` 레이어), 빛(Lighting Mode·Adjustment), 색(Color Adjustment), 하늘의 크기·뒤집기. 하늘 사진 모음(CDN)은 아직 | 하늘 사진 모음: 쓸 수 있는 것을 `toollyst/assets` CDN에, 출처 `CREDITS.md` |
| 여러 사진을 한 사진에 맞추기(노출·화이트밸런스·색) | 레시피·모든 사진에 복사(같은 값만) | F8: 기준 사진에 맞추는 보정(사진마다 다른 값). 이름으로 고른 대상은 사진마다 다시 찾음(M1의 대상 문법) |
| RAW 현상(하이라이트 복구, 색온도) | 없음 | F8로 당김: CDN의 LibRaw WASM으로 소스에서 고비트로 현상한 뒤 8비트(값은 소스 설정이라 다시 현상 가능). 16비트 파이프라인은 F11 끝 그대로 |
| 원본 크기(24–45 MP)와 많은 사진 | 2048 미리보기 후 원본 계산 | 각 단계의 끝에서 45 MP 시간과 메모리를 잼(§4의 3), 모델은 타일로 원본 크기에 |
| 붙인 인물이 배경에 앉게: 드리운 그림자 | 바닥 타원 그림자(`cutout`의 `contactShadow`, 제품용). ✓ 2026-10-21: 판 위의 `cast-shadow`(실루엣을 발에서 땅에 눕혀 방향·길이, 멀수록 흐리고 옅게, 모델 없음). 빛 방향을 사진에서 읽는 것(`relight`)은 아직 | M3(`relight`와 같이): 피사체 마스크를 빛 방향으로 눕히고 멀수록 흐리고 옅게. 빛 방향은 `relight`의 값을 같이 씀 |
| 가장자리가 배경에 녹게(light wrap), 결이 같게(배경과 인물의 흐림·노이즈·그레인 맞추기) | ✓ 2026-10-21: 판 위의 `light-wrap`(판 아래 배경의 빛을 가장자리 안쪽에)·`match-grain`(둘의 노이즈를 재서 그레인을 더하거나 부드럽게), 모델 없음, `filters/composite.ts`. 흐림의 차이(초점)도 됨(2026-10-21: `match-focus`, 둘의 가장자리 흐림을 재서 내용을 그만큼 흐림) | F8: 둘 다 모델 없이. light wrap은 매트 가장자리 안쪽으로 배경을 흐려 얹음, 결 맞추기는 두 쪽의 고주파를 재서 흐림이나 그레인을 더함 |
| 원근·크기·지평선 맞추기 | 손으로 상자 옮기기·크기 | M3: 깊이 모델(MoGe-2)의 카메라 높이·지평선으로 붙인 인물의 크기·자리를 제안(`check` 항목 `scale`·`horizon`), 바꾸는 것은 지금의 `transform` |
| 작업 묶음을 나누기(포토샵 액션·프리셋 팩처럼) | 레시피와 레시피 링크(값만: 주소에 담김) | F5a: 그림(배경·질감)을 담은 레시피를 파일로 나누기(프로젝트 파일의 에셋 묶음과 같은 ZIP). 받은 사람의 인물에 같은 합성 |
| 수준을 재는 법 | — | 사진 보정 단계의 끝마다 쓸 수 있는 실제 사진으로 전문가 결과와 나란히 봄(§4의 6) |

- 그 밖(잡티·큰 물체 지우기, 머리카락·베일 경계, 얼굴형·몸, 옷자락 늘리기)은 이미 M3·F7·M2·M4에 있습니다. 합성 쪽의 머리카락 매트·색 오염 없애기(F7, ViTMatte), 색 맞추기(Harmonization·Match Color), 다시 비추기(`relight`), 배경 흐림(`lens-blur`), 배경 생성(M4)도 [local-models.md](local-models.md)에 있습니다.

## 2d. desktop 배포: 업데이트와 코드 보호 (2026-10-08)

지금 상태(코드에서 확인):

- **업데이트**: 장치는 있습니다. 패키지된 앱이 켜질 때 `electron-updater`가 공개 저장소 `toollyst/photo-desktop`의 최신 릴리스를 읽고, 새 버전을 받아 두었다가 앱을 끌 때 설치합니다(`electron/main.ts`의 `checkForUpdates`, `electron-builder.yml`의 `publish`, zip 대상). 하지만 **macOS는 서명되지 않은 앱의 업데이트를 설치하지 않으므로**, Apple Developer ID로 서명·공증하기 전에는 동작하지 않습니다. 릴리스를 올리는 명령도 없습니다(`package`는 `--publish never`).
- **코드**: 창의 코드는 웹 사이트가 이미 공개로 내놓는 것과 같은 압축된 Next 빌드입니다. 하지만 main·preload는 압축하지 않고 **`main.cjs.map`에 TypeScript 원문(main, 짝짓기, MCP 서버, 파일 권한)이 그대로 실려** 앱 안에 들어갑니다(`scripts/build-electron.mjs`의 `sourcemap: 'linked'`, `files: dist/**`). Electron fuses도 꺼 두지 않아, 앱을 Node로 돌리거나(`ELECTRON_RUN_AS_NODE`) asar를 바꿔 끼운 코드가 앱의 권한으로 돕니다.
- 앱 안의 JavaScript는 어떤 방법으로도 완전히 숨길 수 없습니다. 그래서 목표는 "못 보게"가 아니라 **원문을 싣지 않고, 바꾼 코드가 앱으로 돌지 않게, 비밀은 앱에 두지 않기**입니다(지금 비밀은 없음: 에이전트 토큰은 기기마다 만들고 해시만 저장).

| 무엇 | 내용 | 순서 |
| --- | --- | --- |
| **D0 공개 배포 전 필수** | 서명·공증(Developer ID, `identity: null` 지우고 `mac.notarize`), `release` 명령(`--publish always`, `GH_TOKEN`), 릴리스용 main·preload 압축과 소스 맵 빼기(개발만 맵), fuses(`runAsNode`·`NODE_OPTIONS`·`--inspect` 끔, `onlyLoadAppFromAsar`, asar 무결성), 패키지된 앱에서 업데이트 한 번 확인(0.1.0 → 0.1.1) | 공개 배포 바로 전. 처음 공개하는 버전에 업데이트가 없으면 그 사람들은 다음 버전을 받을 길이 없음 |
| **D1 업데이트 경험** | 받는 중·준비됨을 앱 안에서("다시 시작해 업데이트"), 켜져 있는 동안에도 몇 시간마다 확인, 새 버전의 바뀐 점, 베타 채널(`channel`), 단계적 배포(`stagingPercentage`), 문서 형식이 바뀐 버전에서 예전 앱이 새 파일을 거절하는 말(`MIGRATIONS`의 "Update the app"과 이어짐) | 공개 뒤 |
| **D2 코드 보호 더** | main을 V8 바이트코드로(창의 코드는 웹과 같아 의미 적음), 앱 안 라이선스(EULA) | 필요하면 |
| **D3 Windows** | 서명(코드 서명 인증서), NSIS, 같은 업데이트 길 | 정하지 않음 |

- 창의 코드를 난독화하지는 않습니다: 웹에 이미 공개된 것과 같고, 엔진의 픽셀 루프가 느려집니다.
- 공개 전의 desktop 빌드는 지금처럼 서명 없이 안에서만 씁니다.

## 3. 단계

| 순서 | 단계 | 무엇 | 재료 | 같이 돌릴 것 | 한 날 |
| --- | --- | --- | --- | --- | --- |
| 1 | **F4 마무리** | 대지 브랜치 합치기, verify·E2E, `docs/desktop-strategy.md` 진행 | — | — | 2026-10-19(대지를 main 위에 다시 만듦; E2E는 아직) |
| 2 | **M0·M1 모델 기반·장면** | [local-models.md](local-models.md) §7 그대로: 모델 카탈로그·실행기·`ModelStore`, BiRefNet, 얼굴·사람·하늘·머리카락 영역, 글로 찾기 + 클릭 분할, `get_scene`, 대상 문법(`select_area`의 `target`), 대상 마스크 위의 보정 레시피 몇 개(§2c) | — | F5 (파일이 겹치지 않음) | M0 2026-10-09(카탈로그·실행기·받기, BiRefNet; 2차 §8b로). M1은 아직 |
| 3 | **F5 벡터·글자 마저** | 획(끝·이음·정렬·가변 너비·그라디언트·화살촉), 경로 연산(Outline stroke·Offset·Simplify·패스파인더 나머지·점 종류), 칠(방사형 초점·패턴·여러 칠·획), 글자(경로 위·세로·범위 스타일·이어지는 상자·글자 휨·OpenType) | `core/path-ops`(paper.js), `planText`, `paint-geometry`, `vectorPlan` | M0·M1 | — |
| 3a | **F5a 툴 정리: 프리셋 셋으로** | 툴 73개를 작동하는 자리대로 나눔(§2a): 레이어 프리셋(룩, 지금 layer 자리 42개 + 레시피 40 + 준비된 레이어 18을 카탈로그 하나로), 캔버스 프리셋(canvas 자리 13개: 크기·비율·자르기·회전·대지), 내보내기 프리셋(export 자리 18개 + 분할: 형식·품질·목표 용량·PDF·메타데이터·조각, 저장할 때 고르고 문서에는 마지막 설정만). 칸 하나가 값 여럿을 정하는 것(지금 툴의 계산 필드 10개)은 프리셋의 knob이 받음. 예전 문서는 `MIGRATIONS`로 레이어 단계 + 어느 프리셋에서 왔는지, MCP는 `add_tool`·`apply_recipe`·`add_ready_made`를 하나로, `/tools/<slug>` 주소는 그대로(그 프리셋이 골라진 채 열림) | 툴 카탈로그, `definePreset`, `layerPresets`, 출력 레이어(encode·split·pdf), 대지의 조각 인코더, `download-image`의 `fileFor` | F5 | — |
| 4 | **F7 선택·마스크 프로** | 빠른 선택 붓, 가장자리 다듬기(모델 + 고전 matting), 선택 고치기, 색 범위, 하늘·초점 영역, 이름 있는 선택, 빠른 마스크 | M1의 장면, `core/area.ts`, `maskFlow` | F6 | — |
| 5 | **M3 지우기·넓히기·고치기** | 모델 채우기(`inpaint`의 방식에 `model`: LaMa·MI-GAN), **조금 넓히기 = 캔버스 크기 레이어 + 새 테두리를 모델 채우기**(많이 넓히기는 M4의 생성), 키우기, 노이즈 감소, 깊이로 렌즈 흐림, 몸 다듬기 | M0, 대지 브랜치의 캔버스 크기 레이어, `contentAwareFill` | F8 | 일부 2026-10-09: LaMa 채우기, 키우기, 노이즈 감소(2차 §8b로). 넓히기(`expandCanvas`)·깊이로 렌즈 흐림(`blur`의 `depth`)·몸(2026-10-21, `body` 레이어)도 됨 |
| 6 | **F6 디자인 시스템** | 심볼(판을 가리키는 인스턴스 레이어, 원본을 고치면 모두), 전역 색 견본(`palette`를 `core/`로: 1차 §4의 7과 같은 일), 글자·문단 스타일, 안내선·격자·스마트 가이드(붙기를 순수 함수로, 화면과 `arrange`·`align`이 같이 씀), 라이브러리(플랫폼 `FileStore`) | 판, `transformSteps`, 플랫폼 | F7 | — |
| 7 | **F8 보정·필터 마저** | 빠진 보정 7종, 주파수 분리, 하늘 바꾸기(하늘 사진 + 색 맞추기), 기준 사진에 맞추기, RAW 현상(소스에서), 텍스처·명료도·디헤이즈·렌즈 보정, 모션·방사 흐림, 조명·구름, 엠보스·유화·가장자리, 구형화·트월·파형(유동화·워프의 정해진 획·메시로) | 레이어 spec, `core/box-blur.ts`, `render/liquify.ts` | M3 | — |
| 8 | **M2 얼굴 다듬기** | `face` 레이어, 말 → 손잡이, `reshape_face`, `check` 항목 | M1 | F9 | 2026-10-09: `face` 레이어(모양·피부), `reshape_face`(2차 §8b로). `check` 항목은 아직 |
| 9 | **F9 그리기** | 브러시 엔진(간격·흐름·질감·펜 압력·모양), 채우기 통(= 비슷한 색 선택 + 채우기: 조합), 스포이드, 패턴 도장, 기록 붓, 블롭 브러시·연필(그린 것을 paper.js로 경로), 셰이프 빌더, 블렌드 | `paint` 레이어, `strokes`, F5의 경로 연산 | M2 | — |
| 10 | **F10 레이어 깊게** | 판 안의 판(문서 모델이 바뀜: `MIGRATIONS`), 고급 개체(다른 문서를 레이어로, 비파괴 크기·필터), 판 전체 휘기, 판 아닌 레이어의 스타일, 경사·새틴·오버레이, 효과마다 블렌드, Blend If, 녹아웃, 레이어 구성, 퍼펫 워프, 원근 자르기 | 판, `computeBoard`, `STYLE_PROPS`, `drawMesh` | M4 | — |
| 11 | **M4 생성** | FLUX.2 klein 4B 기기 측정 → 생성 채우기·넓히기·배경 바꾸기·후보 | M3, 굽기 길 | F10 | — |
| 11a | **F12 여러 장·자동화·그래프** | 자동 정렬·파노라마·HDR·초점 쌓기·Stack, 작업 기록과 일괄 처리(레시피·`run` 위에), 변수·데이터 세트, 그래프, 심볼 뿌리기 | 레시피, `run`, M1의 정렬(특징점), 판 | F11 앞부분 | — |
| 11b | **F13 움직임·3D** | 프레임 애니메이션(GIF·APNG 내보내기), 영상 타임라인, 3D | 대지(프레임마다), 내보내기 writer | — | — |
| 11c | **F14 사진 정리(라이트룸 쪽)** | 여러 장 들여오기와 격자, 별점·깃발·색 라벨, 비교하며 고르기, 모음·키워드·메타데이터, 사람이 하는 설정 복사·동기화(사진마다 다시 재는 값까지), 스냅샷·가상 사본. 사진의 사본을 두지 않음(작업 = 원본 참조 + 우리 설정) | 작업(works), 플랫폼 `PhotoSources`·`FileStore`, 레시피, Match Color, M1의 장면 | F8 | — |
| 12 | **F11 교환·인쇄** | PDF 가져오기, 이미지 추적, SVG 가져오기 마저, PSD 마저(판 안의 판·글자 레이어·조정 레이어 ↔ 툴), TIFF·AVIF·RAW 마저(현상은 F8), 대지마다 여러 크기 내보내기, 그리고 끝에 16비트·ICC·CMYK·PDF/X | F10의 판 안의 판, `vectorPlan`, 굽기 | — | — |

- 단계가 끝나면 "한 날"에 날짜를 적고, 어느 차수에 넣었는지는 [releases.md](releases.md)에 적습니다.
- §2c의 수준을 만드는 단계는 M0·M1, F7, M3, F8, M2, M4입니다(공개를 이것에 맞출지는 차수의 일, [releases.md](releases.md)).
- PDF 가져오기와 이미지 추적은 다른 것에 기대지 않으므로, 쓰는 사람이 먼저 원하면 6–7 사이로 당길 수 있습니다.
- 16비트와 CMYK는 렌더 파이프라인(`ImageBitmap`, 캔버스 8비트)을 바꾸는 큰 일이라 F11의 맨 끝에 둡니다.

## 4. 단계마다 같은 끝

각 단계는 아래를 모두 채워야 끝입니다. 지금처럼 빠지면 테스트가 실패하게 둡니다.

1. 엔진·순수 편집과 Vitest, 스키마 UI, MCP(`CAPABILITIES`에 한 줄), 한국어.
2. `check`에 새 항목이 필요하면 더함(예: F5의 경로 위 글자가 넘침, F7의 가장자리).
3. 사진을 다루는 단계는 45 MP 사진의 시간과 메모리를 잼. 벤치 작업 하나(`apps/desktop/bench/tasks.ts`, 예: F5 "경로를 따라 도는 원형 로고", F7 "인물 누끼를 머리카락까지", M3 "사진을 4:5로 넓히기")와 단계 끝에 2–3번 재기. `help` 페이지가 커지면 마스크·스타일처럼 접음(`FOLDS`).
4. Samples 예시 하나와 `uses.ts`.
5. 에이전트 E2E(`callTool`)를 쓰고, 합친 뒤 E2E를 한 번 돌림.
6. 사진 보정·합성 단계는 §2c의 수준을 봄: 쓸 수 있는 실제 사진으로 전문가 결과와 나란히.

## 5. 사용자가 정할 것

AskUserQuestion으로 묻고 답을 여기에 적습니다.

- ~~순서~~ → 위 표대로(사용자, 2026-10-08).
- ~~인쇄~~ → 16비트·ICC·CMYK·PDF/X도 넣되 맨 뒤, F11의 끝(사용자, 2026-10-08).
- ~~툴 정리~~ → 말과 데이터 모두 F5a, F5와 같이(사용자, 2026-10-08).
- ~~보정 수준~~ → 결혼식 보정은 수준의 예이지 기능·단계가 아님. 모자란 능력은 있는 단계에(§2c)(사용자, 2026-10-08).
- ~~desktop 배포~~ → D0은 공개 배포 바로 전(사용자, 2026-10-08).
- F14(라이트룸 쪽)의 순서: 표에는 11c로 두었고, 어디로 당길지는 아직(2026-10-19).
- 차수에 관한 결정(무엇이 몇 차인지, 공개 시점, GPT)은 [releases.md](releases.md).
