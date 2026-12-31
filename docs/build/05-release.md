# 5단계: 호환, 속도, 출시 준비

공개 전에 실제 파일과 실제 기기에서 버티는지 봅니다. 외부 계정이 필요한 일은 사용자가 준비합니다.

진행 상태와 순서는 [README.md](README.md)에 있습니다.

### R-01 PSD·PSB

크기: 큼 · 먼저 끝나야 하는 것: S-71

- **지금**: 조정, 모양, 고급 개체, 스타일을 양쪽으로 바꿈
- **만들 것**
  - 써도 되는 실제 PSD 50개를 열어 그림 차이 재기, 잃는 것을 저장 전에 말하기, 외부 연결 개체와 복잡한 변형
  - 레이어 구성(보임과 옮긴 거리, S-72에서 넘어옴), 획의 경사·경사의 무늬·손으로 그린 윤곽·투명이 든 그라데이션·.asl(S-71에서 넘어옴)
- **완료 기준**
  - 파일마다 차이 숫자와 잃은 것 목록, 우리가 쓴 PSD를 포토샵에서 열기(사용자)

### R-02 AI·PDF·SVG

크기: 큼 · 먼저 끝나야 하는 것: S-61

- **지금**: PDF 호환 `.ai`와 PDF, SVG를 레이어로 엶. SVG·벡터 PDF로 저장
- **만들 것**
  - 실제 파일 50개, 글자가 글자로 남는지, 여러 아트보드, 투명과 그라디언트
- **조사**: AI 전용 데이터의 공개된 문서가 있는지. 없으면 못 하는 것을 분명히 적음
- **완료 기준**
  - 다시 연 결과의 그림 차이와 레이어 수

### R-03 라이트룸에서 넘어오기

크기: 보통 · 먼저 끝나야 하는 것: S-43

- **지금**: XMP 메타데이터는 읽고 씀. 현상 값과 카탈로그는 확인 필요
- **만들 것**
  - XMP의 현상 값과 프리셋을 우리 값으로, 별점·키워드·모음 가져오기
- **조사**: XMP Camera Raw 이름공간, 카탈로그(SQLite) 읽기의 허용 범위
- **완료 기준**
  - 프리셋 20개의 결과를 나란히, 다른 점을 적음

### R-04 4,500만 화소와 수백 장

크기: 큼 · 먼저 끝나야 하는 것: E-07, S-43

- **지금**: 45 MP 묶음의 시간과 메모리를 잰 기록이 없음
- **만들 것**
  - 열기, 편집, 동기화, 내보내기를 45 MP 300장으로 재고 느린 곳 고치기
- **완료 기준**
  - 메모리 예산 안, 화면이 100 ms 넘게 멈추지 않음

### R-05 잃지 않기

크기: 보통 · 먼저 끝나야 하는 것: S-92

- **지금**: 자동 저장, 떠나기 확인, 저장 실패 알림이 있음
- **만들 것**
  - 강제 종료, 디스크 가득, 원본 이동·삭제, 전원 꺼짐을 일부러 만들어 확인
- **완료 기준**
  - 어느 경우에도 편집을 잃지 않거나 무엇을 잃었는지 말함

### R-06 Mac 앱 한국어

크기: 보통 · 먼저 끝나야 하는 것: S-92

- **지금**: desktop은 영어만. Undo 이름과 워커의 안내문도 영어
- **만들 것**
  - desktop 언어 설정, Undo 이름, 워커 문구, 기본 글, 메뉴
- **완료 기준**
  - 한국어 화면에 영어 문장이 남지 않는 시험, 사용자가 한 번 읽음

### R-07 접근성

크기: 보통 · 먼저 끝나야 하는 것: S-92

- **지금**: 부품은 키보드와 이름표를 갖춤. 새 무대 도구는 확인 필요
- **만들 것**
  - 모든 도구의 키보드 대안, 화면 읽기 이름, 대비, 움직임 줄이기
- **완료 기준**
  - WCAG 2.2 AA 자동 검사와 키보드만으로 대표 작업 5개

### R-08 서명과 자동 업데이트

크기: 보통 · 먼저 끝나야 하는 것: 없음

- **지금**: 서명 없음(`identity: null`), 업데이트 코드는 있음
- **만들 것**
  - Developer ID 서명·공증, 릴리스 명령, 한 버전 올려 업데이트 확인
- **완료 기준**
  - 새 Mac에서 경고 없이 열리고 0.1.0 → 0.1.1이 됨. Apple 개발자 계정은 사용자가 준비

### R-09 Windows

크기: 보통 · 먼저 끝나야 하는 것: R-08

- **지금**: 설치본 설정은 있으나 만들어 본 적 없음
- **만들 것**
  - x64·arm64 빌드, 서명, 글꼴·파일 열기·GPU 확인
- **완료 기준**
  - 실제 Windows에서 설치·편집·업데이트

### R-10 모델 파일과 라이선스 고지

크기: 보통 · 먼저 끝나야 하는 것: A-12

- **지금**: ONNX 파일 다수가 개인 저장소에 고정돼 있음
- **만들 것**
  - 원본 가중치에서 다시 변환해 우리 저장소에, 앱 안에 라이선스와 출처 목록
- **완료 기준**
  - 다시 만든 파일의 출력이 같음. 올리기 전에 사용자에게 물음
- **맞춤법 사전**([S-62](items/S-62.md)에서 넘김): 앱에 넣지 않고 쓰는 사람의 기기가 jsDelivr에서 받는 데이터(엔진 `spell-worker/dictionaries.ts`, 31가지). `hunspell-wasm`은 MPL-1.1로 씀. 사전의 라이선스는 저마다이고 GPL만인 것이 있음: 한국어(만든 파일은 GPL-3.0, 낱말은 CC BY-SA 4.0 등), 독일어·체코어·노르웨이어(GPL-2.0), 이탈리아어·우크라이나어(GPL-3.0). 이렇게 쓰는 것이 우리 코드에 걸리지 않는지 변호사에게 물을 것. 출처 목록에 31가지를 모두 적을 것

### R-11 전문가 결과와 나란히

크기: 보통 · 먼저 끝나야 하는 것: N-16

- **지금**: 공개 기준: 결혼식 보정과 인물 합성을 외주 없이([roadmap.md](../roadmap.md) §2c)
- **만들 것**
  - 결혼식, 인물 합성, 제품, 포스터, 로고를 처음부터 끝까지 손으로 만들어 비교
- **완료 기준**
  - 사용자가 나란히 보고 판단. 지적은 새 항목으로

### R-14 특허를 피한 우리 방법

크기: 큼 · 먼저 끝나야 하는 것: E-05, S-27

- **사용자가 정함**(2026-12-25, 원근 펴기를 두고): 특허는 피하고, 그래서 기능을 빼지 않고 우리 방법으로 만듦
- **지금**: 살아 있다고 표시된 특허에 가까울 수 있다고 적어 둔 곳이 기록에 흩어져 있음. 가장 큰 것은 내용 인식 채우기의 방식(PatchMatch, US8285055B1, 2031-04-09까지로 표시, E-04). 그 밖에 복구(US7471417B1, E-21), 큰 채우기와 섞기(E-18, E-23), 순위 필터(E-19), 흐림(E-20, S-16: 필드의 핀 US8831371B2(**청구항 1의 요소가 모두 겹쳐 보임**: 세기가 다른 핀 둘 이상을 마스크 하나에 합침)·US9019310B2, **깊이로 흐리기에서 또렷한 것이 색을 덜 주는 무게 US10410327B2(독립항의 요소가 모두 겹쳐 보임, 누끼의 "배경 흐리게"도 같은 무게: 만들어 본 다른 셈과 먼저 공개된 자료가 [S-16](items/S-16.md)의 4회차에 있음)**, 밝은 곳 밝히기 US10992845B1, 패스 US9723204B2·US9779484B2, 줄인 그림의 심도 흐림 US10810707B2, 초점 매트 US12561768B2, 깊이를 가이드 필터로 다듬기 US12445705B2), 다시 찾기 붓(US8406566, S-22), 파노라마 펴기(US9978120B2, E-17), 게인 맵(US11948281, E-07), 비교와 기록(S-18: 여러 사진을 같은 크기의 칸에 나누기 US8963962B2, 가장자리를 찾아 거둬들이는 붓 US8687015B2, 획의 앞뒤를 XOR한 타일로 되돌리기 US9129416B2. 셋 다 쓰지 않는 요소가 [S-18](items/S-18.md)의 조사에 있음), 선택으로 채우기와 지우기(S-23: **작은 그림에서 찾은 짝을 큰 그림으로 올려 채우기 US9396530B2**(2034-10-15까지로 표시, 지금의 `inpaint`가 단계마다 짝을 올려 시작하므로 요소가 거의 다 겹쳐 보임), **가져올 곳을 칠하는 조각 기반 채우기 US10706509B2**(`sampling`·`samplingStrokes`, 손에는 내놓지 않음), 물체마다 다르게 넓히기 US12536625B2, 전경을 지키며 메우기 US12406342B2, 채우는 중간 해상도 보여 주기 US11200645B2, 두른 띠로 가져올 곳 정하기 US12136199B2. 뒤의 넷은 쓰지 않는 요소가 [S-23](items/S-23.md)에 있음. 다른 셈의 후보: 예시 타일로 채우는 US7088870B2는 끝난 것으로 표시), 마스크(S-24: **그린 영역의 마스크와 색·밝기 범위의 마스크를 합쳐 보정의 세기로 쓰기 US11223744B2**(2037-12-02까지로 추정, **청구항 1에서 쓰지 않는 요소를 찾지 못함**: 붓·그라디언트로 그린 부분을 색·밝기와 겹칠 때. 선택의 교차와 에이전트에 이미 있는 길. 먼저 공개된 자료의 날짜를 확인하지 못함), 마스크 여럿을 찾아 동시에 보이기 US10977844B2·US11468614B2, 앞·뒤·모름에 "지킴"을 더한 지도 US10380723B2(요약만 읽음), 색과 자리를 함께 보는 마스크 US8340406B1, 부드러운 마스크 둘을 합치는 셈 US7701470B2(빼기와 겹치기는 청구항 1의 넓은 문장에서 쓰지 않는 요소를 찾지 못함), 사람을 알아보아 마스크를 다른 사진에 옮기기 US12243121B2(복사할 때 가는 번호와 자리가 "식별자"인지). 쓰지 않는 요소는 [S-24](items/S-24.md)의 특허 표), 리터치 붓(S-30: **저절로 원본을 찾는 복구 US8861868B2**(2032-10-19까지로 표시, 평균색을 빼고 견주어 고르고 막 풀이로 맞추는 지금의 `heal`과 가르지 못함), **두른 것을 끌어 놓는 패치 US9575641B2**(2033-10-23까지로 표시, 놓은 뒤 조각 기반 최적화로 채우는 것만 다름. 옮기기 `move`는 둘째 자리에 기대지 않고 메움: S-29), 칠한 픽셀의 수로 지울 것을 어림하기 US12299858B2, 점을 찾아 고치기 US9613288B2, 먼지 찾기 US9235882B2, 물건의 경계를 완성해 지우기 US10825148B2, 손가락 수로 원본의 모양을 정하기 US9535599B2. 끝난 것으로 표시: 커서 안의 미리보기 US8487963B1(요금 미납, 되살리기 신청 여부). 새 화면 넷은 찾지 못함: 검색이 필요함. 원문과 쓰지 않는 요소는 [S-30](items/S-30.md))
- **원근 펴기의 표**([S-27](items/S-27.md)의 조사. 2026-12-26에 US9049370B2를 뺀 모두의 독립 청구항을 Google Patents에서 끝까지 읽음. "살아 있음"과 날짜는 그 쪽의 표시이고, 견줌은 우리의 읽기이지 법률 판단이 아님)
  - "새 셈"은 가장자리의 화소가 편 그림의 줄에 모이는 양을 세는 것(`gather.ts`, 끝난 US5001766A를 넓힌 것). 자동·전체·수직 맞추기의 단추, 렌즈 보정의 폼, 에이전트가 모두 이것을 씀. 전에 선을 찾아 세우던 셈(`uprightLines`·`standWalls`)은 코드에서 지웠음
  - "선을 쓰는 셋"은 자동 수평(`leanOf`), 사람이 긋는 안내선(`standUp`), 옛 문서만 그리는 `measureLines`

  | 특허 | 독립 청구항(원문의 요소) | 새 셈이 쓰지 않는 요소 | 선을 쓰는 것과 슬라이더 |
  | --- | --- | --- | --- |
  | [US9008460B2](https://patents.google.com/patent/US9008460B2/en) Adobe, 살아 있음(2033-05-14) | 1: "obtaining camera information for an image of a scene ...; computing a homography based on the camera information ... according to one or more human perception-based criteria; and reprojecting the image". 14·19도 "computing a homography based on camera information" | 카메라 정보. 렌즈의 세로·가로는 그릴 때도 초점 거리를 쓰지 않음(`lens.ts`: 반대각선에 대한 비 하나) | 선을 쓰는 셋도 카메라 정보는 쓰지 않음 |
  | [US9582855B2](https://patents.google.com/patent/US9582855B2/en) Adobe, 살아 있음(2033-06-25) | 1은 "a memory configured to maintain camera information"과 그것으로 셈한 호모그래피. **11·18**: "determine image data for a perspective of the feature in the scene, the image data including an axis of the image and lines of the feature that form the perspective of the feature; and compute a planar transformation ... to adjust an alignment of the feature in relation to an axis of the image, ... computed at least in part according to one or more human perception based criteria" | "lines of the feature that form the perspective": 선을 뽑지 않고 그림 전체의 가장자리 화소를 줄마다 셈. 지각 기준은 안심할 수 없음(자동의 한도는 남는 넓이이고 값을 찾은 뒤에 봄) | **사람이 긋는 안내선(`standUp`)은 11·18에서 선을 사람이 정하는 것 말고는 쓰지 않는 요소를 찾지 못함**: 그은 선이 화면에서 똑바르도록 변환을 셈함. 옛 `measureLines`는 가장자리 기울기의 히스토그램으로 정하고 이어진 선은 없음 |
  | [US9098885B2](https://patents.google.com/patent/US9098885B2/en) Adobe, 살아 있음(예상 2033-04-26) | 1: "estimate camera parameters for an image of a scene by identifying a first orthogonal frame having a first set of orthogonal directions and one or more additional orthogonal frames". 12: 두 벌의 직교 방향과 같은 세로 | 카메라 값, 직교하는 틀 | 셋 다 쓰지 않음 |
  | [US9519954B2](https://patents.google.com/patent/US9519954B2/en) Adobe, 살아 있음(예상 2033-04-26) | 1·9: "extracting line segments ...; determining initial values for an energy function according to the extracted line segments; and calibrating camera parameters by iteratively optimizing the energy function to estimate a camera intrinsic parameter matrix, an orientation matrix, and a set of vanishing points". 17은 맨해튼 방향을 더함 | 선분, 카메라의 안쪽 값, 방향 행렬, 소실점 | 카메라 값과 소실점을 쓰지 않음(안내선은 선에 되풀이해 맞추는 것까지는 겹침) |
  | [US9729787B2](https://patents.google.com/patent/US9729787B2/en) Adobe, 살아 있음(예상 2033-04-26) | 1·9·15: "extracting line segments ...; identifying an orthogonal frame ...; estimating an eye-level of the scene ...; and calibrating camera parameters" | 선분, 직교하는 틀, 눈높이, 카메라 값 | 직교하는 틀, 눈높이, 카메라 값을 쓰지 않음 |
  | [US9064309B2](https://patents.google.com/patent/US9064309B2/en) Google, 살아 있음(2033-11-19) | 1·17·19: "extracting a plurality of edgelets ..., each edgelet defined by a location of a pixel having an edge ... and ... a direction of the edge; finding at least one vanishing point in the image based on intersections of pairs of the edges ...; and using the at least one vanishing point to transform the image" | 소실점과 쌍의 교점. 화소의 자리와 가장자리의 방향은 새 셈도 쓰므로 빠지는 것은 이것 하나 | 소실점과 교점을 쓰지 않음 |
  | [US10354364B2](https://patents.google.com/patent/US10354364B2/en) Intel, 살아 있음(2037-11-12) | 1·11·18: "determining a perspective control vanishing point ... based on a plurality of lines ... by dividing an image space ... into a plurality of bins, inserting individual intersection points of the plurality of lines into their respective bins", 그 소실점으로 돌리고 두 선을 맞춰 휨 | 선, 교점, 소실점. 새 셈의 칸은 줄(기울기와 자리)마다 화소를 세는 것이고 교점의 칸이 아님 | 교점과 소실점을 쓰지 않음(`leanOf`의 칸은 선에 던지는 표) |
  | [US11094083B2](https://patents.google.com/patent/US11094083B2/en) Adobe, 살아 있음(2039-08-02) | 1·8·12: "utilize a critical edge detection neural network to generate a vanishing edge map"과 그것으로 카메라 값 | 신경망, 소실점의 지도 | 쓰지 않음 |
  | [US10652472B2](https://patents.google.com/patent/US10652472B2/en) Adobe, 살아 있음(2038-08-13) | 1·8·15: "accessing capture-time orientation data from one or more sensors"와 그것으로 찾은 기준선이나 지평선, 변형의 목표 | 찍을 때의 방향 센서 | 파일의 기울기 기록을 읽지 않음 |
  | [US9092884B2](https://patents.google.com/patent/US9092884B2/en) Microsoft, 살아 있음(2028-10-16) | 1·10·19: "determining a long axis and a short axis, calculating an eccentricity ..., and including the candidate edge object ... if the calculated eccentricity is greater than a predetermined minimum"과 주된 각도로 돌리기(19는 사람이 고른 각도) | 가장자리 덩어리와 이심률, 주된 각도 | 자동 수평(`leanOf`)은 주된 각도로 돌리는 것은 겹치고, 덩어리와 이심률을 쓰지 않음 |
  | [US7990412B2](https://patents.google.com/patent/US7990412B2/en) 살아 있음(2029-12-19) | 22: "generating modified data responsive to the image and a perspective-correction factor ...; determining whether the second perspective is a desired perspective based on input received through the user interface; and ... adjusting the perspective-correction factor ... and re-executing the image-processing algorithm". 1·8·14·19·23·24·29도 같은 되풀이이고 일부는 찍는 장치를 요구 | 새 셈은 사람에게 묻고 되풀이하지 않음 | **원근 슬라이더**(세로·가로·돌리기를 사람이 보며 고치는 것)는 22의 요소가 겹쳐 보임: 라이트룸을 비롯한 슬라이더가 모두 같은 꼴 |
  | [US9049370B2](https://patents.google.com/patent/US9049370B2/en) 못 읽음(쪽이 404, 다른 곳 403) | 선분 길이로 가중한 각도 히스토그램이라는 것까지만 앎(제목) | 선분도 길이로 가중한 각도의 히스토그램도 쓰지 않음 | `leanOf`는 선분이 아니라 화소의 표. 청구항을 읽은 뒤 다시 볼 것 |
  | 끝난 것 | TILT의 셋(US8463073B2, US8818132B2, US8774558B2: "Expired - Fee Related", 저차수 행렬과 볼록 최적화), 뿌리 US5001766A("Expired - Lifetime": 각도마다 줄의 칸에 화소를 세고 "applying an enhancement function ..., and finding the projection that generates the largest value", 3은 선형보다 빠르게 커지는 함수) | 막지 않음. 새 셈은 US5001766A의 것을 돌리기·세로·가로로 넓힌 것 | — |
- **리터치 붓의 표**([S-30](items/S-30.md)의 조사, 청구항 원문은 그 파일의 2절. "살아 있음"과 날짜는 Google Patents의 표시이고, 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 | 남은 것 |
  | --- | --- | --- | --- |
  | [US9575641B2](https://patents.google.com/patent/US9575641B2/en) Adobe, 살아 있음(2033-10-23) | 1: 표시로 두르고, 끄는 동안 그 자리에 가져올 그림을 보이고, 놓은 뒤 "identifying additional contents for the first location ... using a patch-based optimization algorithm" | 놓은 뒤의 조각 기반 최적화. 패치는 끌어 놓은 자리의 그림을 그대로 가져와 둘레의 색에만 맞춤(`layers/patch/render.ts`) | 두르기·끌기·놓기의 화면은 같음. 8·13·18·20은 요약으로만 읽음. **옮기기(`move`)는 S-29가 두 요소를 쓰지 않게 만듦**: 끄는 동안 첫 자리에 둘째 자리의 그림을 넣어 보이지 않고 빗금만 치며, 있던 자리는 옮기기 전의 그림만 보고 메워 둘째 자리를 모름(처음 방식은 신경망, "둘레로"는 조각). 독립항 8·13·18·20의 원문을 읽은 뒤 다시 볼 것 |
  | [US8861868B2](https://patents.google.com/patent/US8861868B2/en) Adobe, 살아 있음(2032-10-19) | 1: "for each target patch, applying one or more transformations ... geometric or photometric ... to each of a plurality of candidate source patches", 가장 맞는 것을 "blending ... using color gradient domain blending techniques" | **가르지 못함**. 다르다고 볼 자리는 고칠 곳이 아니라 둘레만 견주고 한 획에 원본이 하나라는 것 | 저절로 찾는 복구(`retouch/spot.ts`): 평균색을 빼고 견주는 것이 광도 변환, 막 풀이가 그레이디언트 영역 섞기로 읽힐 수 있음. 크기·각도·밝기를 바꾼 후보는 더하지 않음 |
  | [US12299858B2](https://patents.google.com/patent/US12299858B2/en) Adobe, 살아 있음(추정 2042-11-23) | 1·11·17: "determining ... a number of pixels included in the set of pixels; determining, based on the number of pixels, a user intent"와 그 뜻으로 고르지 않은 픽셀까지 지움 | 칠한 픽셀의 수. 여유와 "지우기로" 권하는 문턱은 붓의 지름으로만 정하고, 지우는 곳은 칠한 자국과 그 여유뿐 | — |
  | [US9535599B2](https://patents.google.com/patent/US9535599B2/en) Adobe, 살아 있음(추정 2033-01-14) | 1·16·21(요약으로 읽음): 동시에 닿은 손가락의 수로 가져올 자리의 모양을 정하고 같은 모양으로 칠함 | 손가락의 수. 폰의 원본은 한 손가락으로 정하고 모양은 붓 자국 | 원문을 읽을 것 |
  | [US12367562B2](https://patents.google.com/patent/US12367562B2/en), [US10839575B2](https://patents.google.com/patent/US10839575B2/en) | 영역마다 이름을 붙인 지도를 고쳐 다시 채움 / 채울 곳에 안내를 그림 | 둘 다 없음 | — |
  | [US12395722B2](https://patents.google.com/patent/US12395722B2/en) Adobe, 살아 있음(2043-02-04) | 방해물·그림자를 찾는 신경망 | 없음 | A-07·A-08이 먼저 볼 것 |
  | [US10706509B2](https://patents.google.com/patent/US10706509B2/en) | 둘레로 채울 때 가져올 곳을 칠하는 화면 | 만들지 않음 | — |
  | 새 화면 넷(표시를 끌어 원본 옮기기, 누를 때마다 다른 원본, 되살리는 붓, 얼룩 보기에서 바로 복구) | 겹치는 살아 있는 것을 찾지 못함 | 앞의 둘은 2017·2023의 글에 이미 있음 | 등록 전 공개와 미국 밖은 보지 않음: 변리사의 검색이 필요함 |
- **붙는 안내선**([S-73](items/S-73.md)): 아직 읽지 않은 것. US9323436B2(Microsoft, 도형을 끌 때의 안내선과 같은 간격이라고 함), US10650576B1(Adobe, 클리핑 마스크 안의 것에 붙기라고 함). 2026-12-30에 특허청이 문서를 주지 않음(429). 첫 릴리스 전에 청구항 원문을 읽고, 겹치면 붙는 방법을 우리 것으로 바꿈
- **브러시**([S-74](items/S-74.md)): 아직 읽지 않은 것. 섞는 붓(묻힌 색과 가진 색을 따로 지니는 것이라고 함) US8462173B2·US8599213B2(Adobe), 젖은 잉크를 따로 얹는 층·스레드에서 그리기라고 하는 US9360956B2·US9454254B2·US9529463B2(Microsoft). 2026-12-30에 특허청이 문서를 주지 않음(429). 우리의 셈은 `packages/engine/src/brush/mixer.ts`(묻힌 색은 평균 하나, 붓의 자리마다 지니지 않음)와 `render/strokes/live-brush.ts`. 첫 릴리스 전에 청구항 원문을 읽고, 겹치면 우리 방법으로 바꿈
- **메운 자리의 결**([S-47](items/S-47.md)의 조사, 미국 특허청의 원문. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 | 남은 것 |
  | --- | --- | --- | --- |
  | [US12190484B2](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12190484) Adobe | 1·9·16: 신경망으로 메운 그림에서 "a structure image guide, an image depth guide, and a segmentation image guide"를 만들고 "a patch match model with a weighted cost function"으로 바꿀 픽셀을 찾음 | 길잡이 셋과 무게를 더한 값, 패치매치 | 흐린 색을 길잡이로 조각을 고르는 것은 같은 방향임 |
  | [US12159380B2](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12159380) Adobe | 1·9·16: "generating a plurality of modified digital images", "selecting, utilizing an inpainting curation model" | 여럿을 만들어 모델이 고르기 | 6단계의 생성(여러 후보)이 먼저 볼 것 |
  | [US11501415B2](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11501415) Huawei | 1·11·20: 메우는 신경망이 "a set of attention scores"를 함께 내고, 그 점수로 "an aggregated high-frequency residual image"를 만들어 더함 | 주의 점수, 무게를 준 모음 | 낮은 해상도의 답에 원본의 가는 것을 더하는 큰 틀은 같음 |

- **모양 바꾸기의 표**([S-31](items/S-31.md)의 조사. Google Patents의 원문과 표시. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 | 남은 것 |
  | --- | --- | --- | --- |
  | [US9117253B2](https://patents.google.com/patent/US9117253B2/en) Adobe(원근 워프), 살아 있음(2033-06-17) | 1·15·19·22: 네모 안에서 "a sub-portion ... that is to remain unchanged by the perspective manipulation"을 화면으로 받은 "constraint"로 정하고, 그것이 바뀌지 않는 미리보기를 보임(1·15는 그 표시도) | 바뀌지 않을 곳을 정하는 화면. 변이나 점을 잠그지 않음 | 옮기지 않은 모서리는 그 자리에 있음: "잠그라"는 입력이 아니라 결과라는 것이 우리의 읽기 |
  | [US10832376B2](https://patents.google.com/patent/US10832376B2/en) Adobe(나눈 워프), 살아 있음(2039-02-02) | 1·10·18: 조각마다 "a separate set of control points", 그림을 조각의 변을 따라 나누고, 고친 조각만 휘어 이웃과 "recombining" | 조각마다의 점(면 하나가 모든 점을 지나고 이웃 점을 함께 씀), 조각의 변으로 나누기 | 그리는 칸의 변이 점의 줄과 겹치는 일이 있음(5×5를 16칸으로) |
  | [US20200388082A1](https://patents.google.com/patent/US20200388082A1/en) Adobe(점 여럿), 등록됨 | 1·15: 고른 점 둘 이상에 상자를 그리고 상자로 함께 옮김. 18: 고른 모서리 점들로 "performing a Bezier transformation" | 점 여럿 고르기와 상자, 베지에. 면을 잡아 끌면 가까운 점이 거리만큼 함께 움직임 | — |
  | 끝난 것 | US7567263B2(2021-10-08: 붓으로 왜곡 벡터의 그물을 고치고 얼린 곳을 둠), US7312805B1(2024-04-06) | 막지 않음 | — |
- **얼굴과 몸의 표**([S-32](items/S-32.md)의 조사. Google Patents의 원문과 표시. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 | 남은 것 |
  | --- | --- | --- | --- |
  | [US9646195B1](https://patents.google.com/patent/US9646195B1/en) Adobe(얼굴 그물), 살아 있음(2035-11-11) | 1·9: "generate a face mesh for the face in the image", "construct the deformation fields on the face mesh and combine the deformation fields, the deformation fields including warpable elements formed from the landmark points", "generate the updated face mesh that includes the combined deformation fields", 그 그물을 화면에 보임. 15: "the combination of deformation fields defined on the updated face mesh" | 얼굴의 그물(점을 잇지 않음), 점으로 만든 벡터, 더한 변위장, 고친 그물과 그 화면. 점은 축·가운데·크기를 한 번 재는 데만 쓰고, 그림의 자리가 부위마다의 함수를 차례로 지나 읽을 곳이 정해짐(`layers/face/map.ts`) | 점을 주는 모델의 이름이 MediaPipe "Face Mesh"임. 셈을 고칠 때 점마다 벡터를 두거나 부위마다의 변위장을 만들어 더하지 말 것 |
  | [US10223767B2](https://patents.google.com/patent/US10223767B2/en) 그 이어진 것, 살아 있음(2035-11-13) | 1·9·15: 화면의 그물은 빠지고 나머지는 같음("constructing the deformation fields on a face mesh", "combining", "updated face mesh") | 위와 같음 | 위와 같음 |
  | [US11263723B2](https://patents.google.com/patent/US11263723B2/en) Baidu(줄이고 배경 채우기), 살아 있음(2040-07-16) | 1·8·15: "obtaining a video", 이어진 여러 프레임에서 같은 부위의 윤곽 점을 고르게 함 | 비디오와 프레임 사이의 고르기 | 비디오 클립에 얼굴과 몸 레이어를 붙이면 다시 볼 것 |
- **붓으로 고르기의 표**([S-25](items/S-25.md)의 조사, 청구항은 그 파일의 2절. "살아 있음"과 날짜는 Google Patents의 표시이고, 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 | 남은 것 |
  | --- | --- | --- | --- |
  | [US8050498B2](https://patents.google.com/patent/US8050498B2/en) Adobe(빠른 선택), 살아 있음(2029-11) | 모든 독립항이 획의 표본과 상관없는, 구역마다 일정한 비용(전경·배경·치우침)을 정함 | 일정한 비용. 칸의 값은 칠한 색과 고르지 않은 색의 비, 획에서 거기까지의 길, 획에서 먼 만큼뿐(`spread.ts`). 셈을 고칠 때 모든 칸에 더하는 덤을 넣지 말 것 | 획으로 색을 배워 그래프를 자르는 것 자체는 끝난 US6973212의 것 |
  | [US8655069](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8655069) Microsoft(획 뒤에 고쳐 나누기), 살아 있음 | 가우스 섞음 모델을 획에 더 무겁게 고치거나, 새로 들어온 조각이 획에 닿지 않으면 되돌림 | 둘 다. 섞음 모델이 없고(칸의 색을 그대로 셈), 닿지 않은 조각을 되돌리는 단계가 없음(길의 값으로 처음부터 덜 고름) | — |
  | [US10192129](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10192129) Adobe(딥러닝 고르기)와 그 뒤의 것, 살아 있음 | 표시를 거리 지도로 바꿔 신경망에 넣음 | 거리 지도. 물체 모델(SAM 2.1)은 점의 좌표를 받음 | — |
  | 끝난 것 | US8542923·US8200014(획 도중의 미리보기, 경계 띠만 원본으로 다시: 2026-09-06), US8452087(유지비), US6973212(그래프 컷), US8594428(유지비) | 막지 않음 | — |
- **고르고 비교하기의 표**([S-41](items/S-41.md)의 조사. 첫 줄은 [S-18](items/S-18.md)에서 청구항 24개를 원문으로 읽음. 모두 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US8963962B2](https://patents.google.com/patent/US8963962B2/en) Apple(여러 사진 견주기), 살아 있음(2033-08-14) | 1·6·10·19·22: 비율이 다른 여러 사진을 같은 크기의 칸(평균 비율)에 나누고, 하나를 더하면 칸을 다시 나눔 | 같은 크기의 칸. 사진마다 자기 모양으로 높이가 같은 줄에 놓임(`lookPlaces`) |
  | [US9715751B2](https://patents.google.com/patent/US9715751B2/en) Apple(얼굴로 확대), 살아 있음(2033-07-03) | 1: 얼굴로 확대하라는 조작에, 사진마다 얼굴이 보이는 곳을 되도록 크게 차지하도록 고른 배율로 저절로 확대해 보임 | 얼굴에서 고른 배율. 얼굴 칸은 사진의 짧은 변의 정한 몫을 모든 얼굴에 똑같이 보이고(사람이 막대로 정함), 다음 얼굴로 가기는 100%이거나 보던 배율 그대로 |
  | [US12108140B2](https://patents.google.com/patent/US12108140B2/en) Adobe(맞는 물체의 배율), 살아 있음(2043-02-25) | 한 사진의 두드러진 물체에 준 배율과 자리를, 다른 사진에서 그것과 맞는 물체에 옮김 | 물체 찾기와 맞추기. 모든 사진이 같은 자리(0–1)와 같은 배율이고, 어긋난 것은 사람이 ⌥로 끌어 맞춤 |
  | [US12411588B2](https://patents.google.com/patent/US12411588B2/en)(감은 눈의 분석을 목록에), 살아 있음 | 1: 목록 표시와 한 장 표시, 보관 조작, 사진마다 함께 적어 두는 눈 감김의 분석, 목록에 보관 정보와 눈 감김 정보를 보임 | 적어 두는 분석과 목록의 눈 감김 정보. 크게 볼 때 그 자리에서 셈하고 닫으면 사라짐. 홈의 격자와 거르기에는 없음 |

- **사람과 이름의 표**([S-42](items/S-42.md)의 조사, 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US8189880B2](https://patents.google.com/patent/US8189880B2/en) Microsoft, 살아 있음(2030-02-17) | 1·18: "adding the second face group to the first face group; and responsive to the adding, automatically associating the second face group with an annotation of the first face group". 13: 끌어 놓아 묶음을 합치는 화면 | 묶음을 묶음에 더하기와 끌어 놓기. 이름은 사람이 그 얼굴들에 적거나 고름. 두 사람을 하나로 하는 것도 같은 이름을 적는 것 |
  | [US8121358B2](https://patents.google.com/patent/US8121358B2/en) Cyberlink, 살아 있음(2030-10-30) | 1·9: 얼굴 묶음 사이의 이어진 정도를 정하고, 두 묶음의 얼굴이 저마다 닮은 다른 얼굴과 함께 나온 사진이 있으면 그 정도를 올려, 그것에 따라 얼굴을 보임 | 묶음 사이의 이어진 정도와 함께 나온 얼굴. 묶기는 얼굴의 닮음만 봄(`groupFaces`) |
  | [US9495583B2](https://patents.google.com/patent/US9495583B2/en) Apple, 살아 있음(2033-11-13) | 1·12·21: "deriving a potential correspondence between an additional human face represented in the received image and the first stored facial profile; and ignoring the derived potential correspondence" | 한 사진에서 한 사람을 두 번 세지 않는 규칙. 우리 묶기(`groupFaces`)와 권하기(`suggestedPerson`)는 같은 사진인지 보지 않음 |

- **손으로 모양을 만드는 것의 표**([S-51](items/S-51.md), 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US10460481B2](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10460481) Adobe(셰이퍼의 휘갈기기), 살아 있음(2037-01-31) | 1·12·19: 그은 선 하나가 도형과 걸친 자리를 보고("based on the locational relationship of the single user input") 여러 동작(합치기·지우기·뚫기) 가운데 무엇을 할지 정함 | 자리로 동작을 정하는 것. 있던 셈(`shaperScribble`)이 그대로 이것이어서 뺌(S-51). 그은 것은 새 도형이나 선이 될 뿐이고, 합치기와 파내기는 사람이 고른 방식만 함(S-52). 다시 넣지 말 것 |
  | [US12639820B2](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12639820) Adobe(엮을 곳 찾기), 살아 있음 | 1·8: 두 개체의 윤곽을 만들고, 그것으로 겹친 구역을 정하고, 화면에서 고른 것으로 그 구역의 앞뒤를 정해 그림 | 윤곽, 겹친 구역 찾기, 앞뒤 정하기. 있던 `intertwineFlow`가 그대로 이것이어서 지움(S-52). 이제 사람이 고리를 그리고, 고른 레이어의 사본을 그 고리로 마스크해 맨 위에 둠(`partInFront`). 무엇이 겹쳤는지 보지 않음 |
  | [US12380617B2](https://patents.google.com/patent/US12380617B2/en) Adobe(구역 안의 앞뒤 바꾸기), 살아 있음 | 1: 엮은 묶음에 구역을 주면 그 안의 보이는 순서를 정하고, 바꾼 순서를 셈하고, 표지 값으로 픽셀을 표시해 그 순서로 그림. 10: 표지 값 없이 같은 것 | 보이는 순서를 정하고 바꾼 순서를 셈하는 것, 표지 값, 엮은 묶음. 순서는 그대로이고 마스크한 레이어가 하나 늘 뿐 |
  | [US12243132B2](https://patents.google.com/patent/US12243132B2/en) Adobe(깊이로 엮어 그리기), 살아 있음 | 1: 개체마다 깊이 자리를 정하고, 아래 것의 픽셀을 위 것이 없는 자리에만 그림 | 픽셀마다의 깊이. 레이어는 아래부터 차례로 덮어 그림 |
  | [US8146021B1](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8146021) Adobe(선의 굵기를 끌어 바꾸기), 살아 있음(2009-08-18 출원, 397일 늘어남) | 1·13·20: 끈 자리의 양쪽에서 첫 모서리나 끝을 찾아 한계로 삼고, 그 사이만 바꿈 | 모서리와 끝을 찾는 것, 그것을 한계로 삼는 것. 바뀌는 거리는 사람이 정한 값("닿는 거리")이고, 끝이 그 안이면 끝도 함께 변함(`withWidthPoint`, S-53). 끝을 붙드는 자리를 저절로 두지 말 것. 한쪽만 굵게(S-95)도 같은 거리로 변함 |

- **색의 표**([S-54](items/S-54.md), 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US8085276](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8085276) Adobe(조화색으로 다시 칠하기), 살아 있음(2006-11-30 출원, 207일 늘어남: 2027-06-25까지로 셈). 이어진 [US8373720](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8373720)은 앞의 것과 함께 끝나기로 함 | 독립항 모두: 쓰인 색을 읽고, 고른 조화색 묶음의 색 수만큼 그 색들을 나누고, 규칙으로 새 색을 만들어 입힘 | 조화색 묶음을 그림에 입히는 것, 쓰인 색을 나누는 것. 어울리는 색은 견본으로만 더해지고(`addHarmony`), 색 바꾸기는 사람이 색마다 바꿀 색을 고름(`recolorFrom`) |
  | [US11410346](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11410346) Adobe(비율로 보이는 색 띠), 살아 있음(2021-01-28 출원) | 독립항 모두: 색을 묶고, 묶음마다 대표 색과 무게를 정해 비율 팔레트를 만들고, 그것을 바꾸면 다시 칠함 | 묶기, 대표 색, 무게. 쓰인 색을 있는 그대로 하나씩 늘어놓고(`colorsUsed`), 얼마나 쓰였는지는 보이지 않음. 비슷한 색을 묶거나 비율로 보이게 만들지 말 것 |

- **얼굴의 잡티의 표**([A-08](items/A-08.md), 검색에 나온 청구항의 글로 봄. 원문 전체는 아직이라 사용자나 변호사가 열어 보아야 함)

  | 특허 | 독립항이 말하는 것 | 우리가 쓰지 않는 요소 | 변호사에게 |
  | --- | --- | --- | --- |
  | [US8345114](https://patents.google.com/patent/US8345114), [US9007480](https://patents.google.com/patent/US9007480B2/en), [US8902326](https://patents.google.com/patent/US8902326) FotoNation, 2029년쯤까지로 셈 | 얼굴을 찾아 피부를 눈·입에서 나누고, 잡티 없는 피부와 **밝기**가 문턱만큼 다른 곳을 찾아, 그 밝기를 **부드럽게 한 값**으로 바꾼 그림을 만듦 | 부드럽게 하기. 우리는 자국마다 다른 자리의 결을 가져옴(복구 획). 고르는 값도 밝기가 아니라 초록과 빨강을 먹는 정도의 차이 | 얼굴과 피부를 나누는 앞부분이 같음. "부드럽게"가 다른 자리의 결로 바꾸는 것까지 말하는지 |

- **감은 눈의 표**([N-04](items/N-04.md), Google Patents의 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립항이 말하는 것 | 우리가 쓰지 않는 요소 | 변호사에게 |
  | --- | --- | --- | --- |
  | [US9619732](https://patents.google.com/patent/US9619732B2/en) Google, 살아 있음(2033년까지로 셈) | 사진들을 묶음으로 나누고, 묶음 하나를 골라 그 안에서 바탕 사진과 둘째 사진을 고르고, 둘째의 픽셀로 바탕의 눈을 바꿈 | 묶음으로 나누기, 바탕을 앱이 고르기. 바탕은 사람이 연 사진이고, 찍은 때를 보지 않고 누구인지로만 찾으며, 눈은 사람이 누름. 연속 촬영을 묶어 저절로 고르게 만들지 말 것 | 같은 사람의 사진을 찾은 목록이 "묶음"으로 읽힐 수 있는지 |
  | [US8031970](https://patents.google.com/patent/US8031970B2/en) ArcSoft, 살아 있음(2030년까지로 셈) | 가로 Haar 필터로 눈의 가장자리를 재고, 살색을 걸러내고, k-평균으로 눈동자를 찾아 넓이를 정함 | 모두. 우리는 얼굴의 점(눈꼬리·눈썹·코)으로 자리를 맞춤 | — |

- **목업의 표**([N-05](items/N-05.md), 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립항이 말하는 것 | 우리가 쓰지 않는 요소 | 변호사에게 |
  | --- | --- | --- | --- |
  | [US12229892](https://patents.google.com/patent/US12229892B2/en) Adobe, 살아 있음(2043년쯤까지로 셈) | 사진의 깊이를 짐작하고, 그것으로 3D 메시를 만들고, 벡터 그림을 메시로 투영 | 깊이, 점 구름, 3D 메시. 물건의 2D 윤곽에 네 모서리나 원통의 식을 맞춤(`surface/find.ts`). 깊이 모델로 면을 찾게 만들지 말 것 | 원통의 식으로 그림을 옮기는 것이 "투영"으로 읽힐 수 있는지 |
  | [US12307626](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12307626) Adobe, 살아 있음 | 원통에 감는 조각들의 양 끝에 폭이 0인 조각을 두고 가려진 부분을 거기에 옮김 | 폭이 0인 조각. 보이는 앞쪽만 그림 | — |
  | [US11557077](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11557077) LiveSurface, 살아 있음(2036년쯤까지로 셈) | 2D 면의 윤곽 네 토막을 찾고, 원근 모델로 3D 등뼈와 단면을 만들어 쓸어 낸 3D 모델을 다시 투영 | 등뼈, 단면, 쓸어 낸 모델 | 원통의 양옆과 위아래가 "윤곽 네 토막"으로 읽힐 수 있는지 |

- **그림을 벡터로의 표**([S-57](items/S-57.md), 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립항이 말하는 것 | 우리가 쓰지 않는 요소 | 변호사에게 |
  | --- | --- | --- | --- |
  | [US7512265](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7512265) Adobe, 살아 있음(2027-04-11까지로 셈) | 구역들에 색이 비슷한 차례를 매기고, 그 차례로 이웃한 구역을 저절로 합침. 12·24항은 평면 지도에서 필요 없는 변과 꼭짓점을 지우는 것까지 | 구역의 차례 매기기와 합치기. 픽셀마다 가장 가까운 색을 정할 뿐이고, 아주 작은 점만 둘레의 색으로 바꿈 | 작은 점을 바꾸는 것이 "합치기"인지 |
  | [US7515745](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7515745) Adobe, 살아 있음(2027-03-16까지로 셈) | 구역·변·꼭짓점이 있는 평면 지도를 만들고, 구역의 이어짐을 알아내고, 그 지도로 추적한 그림을 만듦 | 변과 꼭짓점의 지도. 색마다 자기 가리개의 닫힌 윤곽만 뽑음 | 색마다의 윤곽을 모은 것이 "평면 지도"로 읽힐 수 있는지 |
  | [US7929755](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7929755) Adobe, 끝난 것으로 셈(앞의 것과 함께 끝나겠다고 함, 2025-09-22) | 그림에서 구역이 있는 평면 지도를 만들어 추적함 | 같음 | 끝난 날을 확인할 것 |
  | [US11257256](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11257256) Adobe(가장자리의 토막 고르기), 살아 있음 | 그림의 물체마다 가장자리를 베지어 경로로 만들고, 사람이 찍은 시작점과 끝점 사이의 토막 하나를 골라 그것만 보임 | 시작점과 끝점, 토막 고르기. 우리는 추적한 것을 모두 레이어로 넣음 | — |
  | [US11395011](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11395011) Evernote(그림을 베지어로), 살아 있음 | 윤곽의 점마다 접선을 만들고, 많이 휜 자리를 찾아 그 **양옆에 나눌 점 둘**을 두고, 그 점들을 잇는 매끈한 곡선을 맞춤 | 휜 자리의 양옆에 두는 점 둘. 우리는 모서리 자리에 점 하나이고, 나머지는 오차 안에서 가장 멀리 가는 곡선의 끝. 휜 자리 양옆에 점을 두지 말 것 | — |
  | [US10743035](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10743035) Evernote(앞의 것의 앞선 특허), 살아 있음 | 윤곽의 점마다 접선을 만들고, 왼쪽과 오른쪽 접선 사이의 **각도가 정한 값보다 작은 점**을 날카로운 점으로 찾아 거기에 나눌 점을 두고, 그 사이를 매끈한 곡선으로 이음 | 점마다의 접선, 각도로 모서리를 정하는 것. 처음에 만든 셈이 이것에 가까워 바꿈(S-57): 그 둘레의 점을 굽은 선 하나로 볼 때와 만나는 두 직선으로 볼 때의 어긋남을 견주어, 두 직선이 훨씬 가까운 자리를 모서리로 봄(`trace/fit.ts`의 `cornersOf`). 각도를 재는 것으로 되돌리지 말 것 | 어긋남을 견주는 것이 "각도"와 같은 것으로 읽힐 수 있는지. 더 앞선 [US10212457](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10212457)의 20항은 접선이 끊기는 점에 휜 자리 양옆의 점까지 있어야 함(더 좁음) |
  | [US12243135](https://patents.google.com/patent/US12243135) Adobe(벡터 물체의 블렌드), 살아 있음 | 요약만 읽음: 두 물체의 경로를 짝짓는 값을 셈해 사이의 모양을 만듦 | 짝짓는 값. 우리의 블렌드(S-56)는 점의 수가 맞는 것끼리만, 순서대로 섞음 | 청구항을 읽은 뒤 다시 볼 것 |

- **글자의 표**([S-60](items/S-60.md), 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 독립 청구항(원문의 요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US11069027](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11069027) Adobe(글자의 변형), 살아 있음 | 고른 여러 글자의 상자를 **이어 한 상자로 만들고**, 그 상자의 변형을 글자마다에 옮김 | 여러 글자의 한 상자. "글자 하나씩"은 글자 하나만 옮기고, 여러 글자는 값(크기, 기준선)으로 바꿈 |
  | [US10592590](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10592590) Adobe(글꼴 미리보기), 살아 있음 | **고른 글꼴과 비슷한** 기기에 없는 글꼴의 목록을 보이고, 미리보기에 준 글자를 뺀 **나머지만** 보냄 | 비슷한 글꼴의 목록, 나머지만 보내기. 우리의 목록은 이름·종류·글자로 거른 전부이고, 글꼴의 파일은 Google이 주는 그대로 받음 |

- **사진 속 글자의 표**([A-12](items/A-12.md), 앞의 넷은 검색에 나온 청구항의 글로, 뒤의 둘은 요약만 봄. 원문은 사용자가 붙여 주는 대로 다시 견줌)

  | 특허 | 말하는 것 | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | US9501724, US10515295, US10528649 Adobe(신경망으로 글꼴 알아보기), 살아 있음 | 학습한 신경망에 글자의 그림을 넣어 글꼴이나 비슷한 정도를 얻음 | 글꼴의 신경망. 읽은 글을 후보 글꼴로 **그려서** 겹쳐 견주고, 표(`faces.bin`)는 글자 그림을 줄인 것(주성분)이지 학습한 분류기가 아님. 글꼴을 맞히는 모델을 넣지 말 것 |
  | US11657602(그림의 글꼴 찾기), 살아 있음 | 글자 그림으로 글꼴을 찾는 신경망 | 같음 |
  | US12175574(글자와 모양을 다시 만들어 레이어로) | 요약만 읽음: 그림에서 글자와 모양을 다시 만들어 자리를 맞춤 | 청구항을 읽은 뒤 견줌 |
  | US12277688(여러 일을 하는 모델로 글자와 배경을 함께) | 요약만 읽음: 한 모델이 글자와 배경을 함께 가름 | 한 모델로 함께 하는 것. 찾기, 읽기, 배경은 저마다 따로이고 배경은 모델 없이도 됨 |

- **글자 배치**([S-61](items/S-61.md)): 선의 시작점 끌기, 상자 잇기, 둘러 흐르기에 걸리는 살아 있는 특허는 웹 검색에서 나오지 않음(검색이 특허 문서를 거의 주지 않아 없다는 뜻은 아님). 변호사에게 찾아 달라고 할 것

- **그래프의 표**([S-59](items/S-59.md), 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 | 변호사에게 물을 것 |
  | --- | --- | --- | --- |
  | [US12555281](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12555281) Adobe(그래프 합치기), 살아 있음(2022-11-03 출원) | 독립항 1·6·11 모두: 캔버스의 그림 하나의 모양에 자료를 묶어 첫 그래프를 만들고, 둘째 그래프를 만들고, 둘의 0의 자리를 맞춰 **셋째 그래프로 합침** | 그린 그림에서 그래프를 만드는 것, 두 그래프를 합치는 것. 우리 그래프(S-59)는 표에서만 만들고 하나씩임 | 그래프를 합치는 기능을 넣게 되면 다시 읽음 |

- **원근의 표**([S-58](items/S-58.md), 청구항을 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 | 변호사에게 물을 것 |
  | --- | --- | --- | --- |
  | [US8416237](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8416237) Adobe(원근의 안내선), 살아 있음 | 있는 물체의 **모서리 위 점**이 소실점에서 오는 선 위의 붙임점이고, 포인터가 거기에 붙고, **새 물체를 그 점에서 그리며** 모서리를 그 선에 맞춤(독립항 1·12·20) | 붙임점, 붙임점에서 새로 그리는 것. 우리 원근 도구(S-58)는 이미 있는 레이어를 벽의 칸 좌표로 옮기고, 다른 물체를 보지 않음. 다른 물체의 모서리나 소실점 선에 저절로 붙는 안내선을 더하지 말 것 | — |

- **라이브 페인트의 표**([S-55](items/S-55.md), 원문으로 읽음. 견줌은 우리의 읽기이지 법률 판단이 아님)

  | 특허 | 청구항(요소) | 우리가 쓰지 않는 요소 |
  | --- | --- | --- |
  | [US7613341](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7613341) Adobe(그림의 틈 찾기), 살아 있음(2005-04-19 출원, 746일 늘어남: 2027-05-05까지로 셈) | 독립항 모두: 셈하는 선을 그림 위로 훑어 가며, 그 선 위에서 선분의 끝점을 찾고, 다른 선분까지의 거리를 가장 큰 틈과 견줌 | 훑는 선. 열린 끝마다 가장 가까운 선까지의 거리를 바로 잼(`gapLines`). 빠르게 만들려고 훑는 선을 넣지 말 것 |
  | [US11682146](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/11682146)과 이어진 [US12597178](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12597178) Adobe(경로의 한 토막만 고치기), 살아 있음(2021-11-09 출원, 늘어난 날 0) | 독립항 모두: 경로를 토막으로 떼고, 한 토막의 색이나 굵기를 고치고, 고친 토막과 옆 토막 사이에 둘을 잇는 이음을 저절로 만들어 그림 | 이음을 만드는 것. 토막마다 자기 획을 끝이 둥글게 그을 뿐이고, 사이에 두는 그림이 없음(`layers/live-paint/vector.ts`). 색이 다른 토막 사이를 메우거나 섞는 이음을 넣지 말 것. 둥근 끝이 이음으로 읽힐 수 있는지는 변호사에게 물을 것 |
  | 같은 일의 앞선 것: [US7652668](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7652668)(틈 메우기), [US7646386](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7646386)·[US7256785](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7256785)(고친 뒤의 색) | 끝난 것으로 셈(2026-05-03, 2025-04-19). 날짜는 변호사가 확인할 것 | — |

- **만들 것**
  - `docs/build/items`의 특허 줄을 모두 모아 한 표로: 우리 셈, 특허의 독립 청구항(원문), 겹치는 요소와 겹치지 않는 요소
  - 요소가 모두 겹치거나 가를 수 없는 것은 다른 셈으로 바꿈. 같은 사진에서 품질과 속도가 지금보다 나쁘지 않아야 하고, 옛 문서의 그림은 그대로
- **완료 기준**
  - 표의 모든 줄에 쓰지 않는 요소가 하나 이상 적혀 있거나 셈을 바꿈
  - 바꾼 셈이 그 기능의 원래 완료 기준을 모두 지남
  - 표는 사용자가 변리사에게 그대로 넘길 수 있음(판단은 변리사의 것)

### R-12 첫 공개

크기: 작음 · 먼저 끝나야 하는 것: R-05, R-06, R-08, R-11, R-14

- **지금**: 홈페이지는 "Coming soon"
- **만들 것**
  - 릴리스 저장소, 다운로드 주소, 홈페이지의 기능 설명을 실제와 맞추기
- **완료 기준**
  - 공개는 사용자의 말이 있을 때만. 생성 AI를 기다릴지도 그때 정함

### R-15 전체 정리와 속도

크기: 큼 · 먼저 끝나야 하는 것: 없음

- **지금**: 기능이 늘면서 시험과 시작이 느려짐(사용자, 2026-12-31)
- **만들 것**: 시험, CI, 앱의 시작, 폴더, 문서를 함께. 시험은 빼지 않음. 잰 표와 순서는 [items/R-15.md](items/R-15.md)
