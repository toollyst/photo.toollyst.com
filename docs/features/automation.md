# 여러 장과 자동화

AGENTS.md에서 옮긴 기능의 자세한 설명입니다(액션과 일괄 처리, 내보내기, 여러 장 맞추기(노출·자동 동기화·Auto·현상 사전 설정)). 규칙은 [AGENTS.md](../../AGENTS.md)에 있습니다.

## 액션과 일괄 처리

**액션과 일괄 처리**(S-44, 포토샵의 Actions·Batch): 사람이 한 편집을 이름으로 기록해 다른 사진에 다시 합니다. 적힌 숫자를 되풀이하는 것이 아니라, 자리는 몫으로 옮기고 사진을 보고 정한 것은 그 사진에서 다시 정합니다.

- **기록**(`doc`의 `actions.ts`): Undo 단계 하나가 명령 하나입니다(취소한 편집은 빠지고, 슬라이더 끌기는 하나). 에디터의 `recordAction`·`finishRecording`(무대 위 표시 `editor-beginner`의 `RecordingPill`)이나, 이미 한 편집을 기록에서 `keepFromHere`(그 줄부터)로. 에이전트는 `startRecording`·`stopRecording`·`actionFromHistory`.
- **명령이 담는 것**: 더한 단계·판과 그 자리(`below`, 그때 맨 위였으면 `onTop`: 어떤 사진에서도, 차례를 바꿔도 맨 위), 바뀐 값·숨김·잠금·판, 순서, 지움, 영역, `layout`. 자르기·크기·돌리기는 `canvas`로 따로 두고 먼저 해서, 받는 사진에 있던 것이 손으로 자를 때처럼 따라갑니다(`settleOn`).
- **무엇을 고치는지**(`StepTarget`): 사진 자신의 것(노출, 곡선, 자르기: `own`)은 그 종류의 것을 고치고 없으면 만듭니다. 액션이 만든 것은 참조(`ref`), 사진에 있던 레이어는 종류와 순번. RAW의 노출·색온도는 사람이 보는 값으로 읽고 받는 사진이 RAW면 카메라 데이터에 둡니다(S-43과 같은 `sync-light.ts`).
- **앞 사진의 픽셀**: 마스크(값이 객체여도), 고른 영역, 픽셀 레이어에 앞 사진의 에셋이 있으면 `pixels`이고 재생하지 않습니다. 모델로 찾은 하늘·피사체는 물음으로 가서(`sentStep`) 사진마다 다시 찾습니다. 사람이 파일에서 가져온 것(로고)과 LUT의 표는 액션과 함께 갑니다(`actionAssets`).
- **사진마다 다시 찾기**(`Edit.again`, `doc`의 `again.ts`): 편집을 만드는 곳이 무엇을 물었는지 적습니다(`foundBy`: 자동, 수평, 원근, 렌즈 프로필, 병합·래스터화·Stamp). `playFlow`가 그 사진을 보고(`FindPorts`: 에디터의 `PhotoApart.ports`) 다시 정하고, 찾지 못하면 그 명령만 넘기고 까닭(`unfound`)을 적습니다. 끄면(`anew: false`) 앞 사진의 값 그대로입니다. 새로 사진을 보고 정하는 편집을 만들면 `foundBy`로 감싸고 `Playing.asked`에 한 갈래를 더합니다.
- **고치기**: `changedAction`(이름, 명령 하나의 켜기·값·차례·지우기·다시 찾기), 꺼진 단계나 뒤로 간 단계에 기대는 명령은 `lostCommands`.
- **두는 곳**(에디터의 `entities/action`): `actions/<id>/action.json`(값까지)과 `about.json`(이름, 만든 때, 명령의 라벨, 에셋이 있는 곳; 나중에 써서 이것이 있어야 액션), `assets/<에셋>`(사람의 파일에 없는 픽셀만; 사람의 파일은 참조). 목록은 about만 읽습니다. 크기는 디스크가 정하고, 못 쓰면 까닭을 말하고 기록은 그대로 남습니다. 지우면 되돌리는 함수를 돌려줍니다.
- **돌리기**: 편집 붙여넣기와 한 길입니다(`widgets/put-on-photos`의 `Making`: 한 사진의 문서를 새 문서로. 편집·사전 설정은 `pasteMaking`, 액션은 `actionMaking`). 그래서 미리 보는 그림과 결과가 같은 셈이고, 진행·멈춤·한 번에 되돌리기·썸네일이 같습니다. 읽지 못한 사진은 나머지가 끝난 뒤 몇 장인지 말하고 "다시 하기"가 그것만 합니다(붙여넣기도). 넘긴 단계는 알림과 그 사진의 그림에서 말합니다.
- **창**(`ui/play-dialog.tsx`, `askPlay(ids)`): 고른 사진 여섯 장까지 돌린 모습, 액션 목록(첫 사진에 해 본 작은 그림), 고른 액션의 단계(`ui/commands.tsx`: 끄기, 끌거나 ⌥↑↓로 차례, 값(`step-form`의 `ValuesForm`), 다시 찾기, 지우기). 고친 것은 바로 그림에 보이고 잠시 뒤 기기에 씁니다(`ActionDraft`). 들어가는 길은 홈 사진의 메뉴와 편집기 사진의 ⋯.
- MCP `actions`(list·record·stop·from_history·play·change·remove; 열린 사진은 제안으로, 열지 않은 작업은 쓰기 권한), 기능 `actions`.
- 시험: `packages/doc/test/history/actions.test.ts`·`actions-anew.test.ts`, `packages/editor/test/features/actions-kept.test.ts`, E2E `play-action*.spec.ts`·`engine/files/actions.spec.ts`, 재는 스펙 `bench/paste-edits.spec.ts`.

## 여러 장 맞추기

**여러 장 맞추기**(라이트룸): **Match Total Exposures**는 `doc`의 `matchExposureFlow`(`exposure.ts`): 사진 자신의 설정만(레이어·내보내기 빼고, `ownSettings`) 창의 포트 `measure`가 긴 변 256 px(`MEASURE_SIDE`)로 그린 것을 엔진 `core/color/exposure.ts`의 `lightKey`(선형 휘도의 기하 평균, stop)로 재고, 기준 사진과 같아지도록 사진 자신의 노출(Adjust의 `exposure`, RAW는 카메라 데이터 `raw`의 스톱)을 정함(`nextExposure`: 처음은 보통 기울기, 다음은 잰 기울기로, 1/20 stop 안이나 세 번 더 그릴 때까지; 범위가 모자라면 `off`). 사진마다 편집 하나(`setExposure`, Undo 하나). 에디터 `matchTotalExposures`(`features/sync-settings`), 기능 `match-exposure`. **Auto Sync**: `doc`의 `carriedChanges(before, after, parts)`(바뀐 값만, 더하거나 숨기거나 지운 사진 자신의 단계; 레이어·얼굴·다른 사진을 읽는 단계는 빼고, Adjust는 값마다 부분)와 `carryChanges(target, changes)`(같은 종류의 n번째 단계에, 없으면 레이어 아래에 더함). 에디터의 `entities/photo`의 `setAutoSync({ from, to?, parts? } | null)`(기본 꺼짐, 이번 방문만, 그 사진을 닫거나 한 장만 남으면 꺼짐; `from: null`이면 열린 것 가운데 어느 것을 바꿔도)이고 스토어의 `commit`이 `from`의 편집마다 다른 사진에 커밋(사진마다 Undo 하나, 슬라이더 끌기는 거기서도 하나로 합침). 켜져 있는 동안의 Undo·Redo는 같은 변경(`changeOf`)이 맨 위에 있는 다른 사진에서도 함께 됨. 화면은 사진 줄의 단추와 사진의 ⋯(`changeTogether`: 자르기·리터치·크기·내보내기·레이어는 빼고), 켜진 동안 무대 위의 표시(`TogetherPill`). 기능 `auto-sync`. **Auto**(라이트룸의 기본 › 자동과 화이트 밸런스 › 자동): `doc`의 `autoSettingsFlow`(`auto-settings.ts`)가 사진 자신의 설정을 Auto가 정할 값만 0으로 두고 사진 자신의 색 단계 넷(흑백·색 혼합·포인트 색상·컬러 그레이딩)은 뺀 채(`own.ts`의 `withoutOwnColor`: 흑백이든 컬러든 같은 답) 긴 변 256 px로 그려(포트 `measure`; 그래서 두 번 해도 같고, 여러 장이면 사진마다 따로 잼) 엔진 `core/color/auto-settings.ts`의 순수 함수로 정함: `pictureStats`(빛·끝 0.1%·어두운·밝은 몫·퍼짐·채도·회색에 가까운 픽셀의 평균색), 노출은 Match Total Exposures처럼 몇 번 그려 `AUTO_LIGHT`로(±75, RAW는 ±3.75스톱), `autoTone`(하이라이트·섀도·흰색·검정·대비·바이브런스·채도), 마지막에 `autoWhiteBalance`(Adjust가 노출·대비 뒤에 빨강·파랑을 옮기므로 그 값들을 넣고 다시 잰 회색으로 색온도·색조). 사진 자신의 Adjust·Tone(RAW의 노출·색온도·색조는 `raw`)에 편집 하나(`setAutoValues`, Undo 하나). RAW의 화이트 밸런스는 카메라 데이터의 빛에서 먼저 정하고 그 위에서 톤을 잼. 그 레이어를 숨기거나 잠갔으면 바꾸지 않고 말함(`held`). **재는 포트 `measure`**(에디터 `entities/photo/lib/measure.ts`): 긴 변 1024 px로 한 번 줄인 원본에 사진 자신의 단계를 그려 픽셀로 돌려줌(크기만 바꾸는 단계는 뺌). 누끼와 모델로 채운 지우기는 다시 돌리지 않고, 워커가 가진 그 단계의 앞뒤 그림을 견줘 그 단계가 바꾼 곳은 세지 않음(그래서 흰 배경을 재지 않음). 부분은 `AUTO_PARTS`(white-balance·tone). 에디터 `autoPhotoSettings(photoIds, parts)`(`features/sync-settings`), 기능 `auto-settings`. **현상 사전 설정**(라이트룸의 Presets, 사람의 것; 준비된 것은 없음): `doc`의 `develop-presets.ts`(`DevelopPreset`: 이름·무리·부분(`PRESET_PARTS`: 레이어·내보내기는 빼고)·그 부분의 사진 자신의 단계(Adjust는 통째로, 동기화가 부분의 값만); `developPresetOf`, `applyDevelopPreset(target, preset, amount, assets)`: 양 0–200(라이트룸의 Amount)이면 숫자 값마다 그 사진의 n번째 같은 종류(없으면 기본값)에서 그만큼, 범위 안, 마스크 값은 그대로; 부분 보정(`masks`)도 담아 라이트룸의 적응형 사전 설정처럼 사진마다 마스크를 다시 찾음; 그다음 Sync Settings라 사전 설정에 없는 부분은 재설정, Undo 하나; 단계가 쓰는 파일(LUT의 표)은 `assets`로 받아 편집의 에셋으로 같은 에셋 id로 들어감, `developPresetAssets`). **기기의 FileStore에 둠**(RT-165, 예전의 설정값 `toollyst:develop-presets` 하나는 지움: 단계만 담고 LUT의 표 같은 에셋은 담지 않아 원본 사진이 에셋을 놓으면 "This LUT’s table is missing."이 났고, 리터치 획·브러시 마스크가 몇 MB를 넘으면 "기기가 아무것도 두지 않음"으로 읽혔음): `develop-presets/index.json`(사전 설정마다 이름·무리·부분·쓰는 에셋 id, 둔 파일마다 형식: 목록은 이것만 읽음), `develop-presets/presets/<id>.json`(사전 설정 전체, 걸 때 읽음: 크기는 디스크만큼), `develop-presets/assets/<에셋 id>`(단계가 쓰는 파일의 바이트). `library/`(작업의 것, Recent를 끄면 함께 지워짐)와 다른 폴더. 저장은 파일 → 사전 설정 → 색인 순서이고 색인이 마지막이며, 같은 이름으로 다시 두면 새 파일에 쓰고 색인이 바뀐 뒤에야 옛 파일을 지움. 실패하면(디스크, 사진에 없는 파일) 왜인지 말하고(`Couldn’t save the preset: …`, 지우기는 `Couldn’t change the presets: …`) 쓴 것을 지워 전의 사전 설정이 그대로 남음. 어떤 사전 설정도 쓰지 않는 파일은 지움. **그 사진의 픽셀·레이어를 쥔 영역 마스크는 담지 않음**(사진 쪽에 남김): 라이트룸의 사전 설정이 담는 마스크는 사진마다 다시 찾는 것(피사체·하늘·사람·색·밝기 범위)이거나 스스로 그리는 것(선형·원형 그라디언트, 브러시 획)이고, 우리도 그 둘은 그대로 담음(브러시 획은 0–1 좌표라 에셋이 아님). 영역 안의 `pixels`(불러온 알파 채널)·`layer` 부분이나 한 레이어에서 샘플한 부분(`from`)은 그 사진의 모양이라 다른 사진에 걸면 첫 사진의 윤곽이 엉뚱한 자리에 생김: 그래서 픽셀 마스크·클립(`HELD_MASKS`)과 같이 그 단계는 그 사진의 것으로 두고(`doc`의 `syncPartOf`), 동기화·자동 동기화·사전 설정이 같은 규칙. 에디터 `features/works`의 `develop-presets.ts`(`developPresets`(목록)·`developPreset(name)`(사전 설정과 파일)·`saveDevelopPreset`·`keepDevelopPreset`·`renameDevelopPreset`·`removeDevelopPreset`; 거는 것은 아래 "편집 붙여넣기"의 `pasteEdits`), 가져오기(`importPhotos`의 `preset`)도 파일째 걺. 시험 `packages/editor/test/features/develop-presets-kept.test.ts`, 기능 `develop-presets`, MCP `copy_to_all_photos`의 `action`(`save_preset`·`apply_preset`(작업은 쓰기 권한)·`remove_preset`·`list_presets`)과 `preset`(`name`·`amount`·`group`). 에이전트는 `copy_to_all_photos`의 `action`(`match_exposures`, `auto`(이 사진 또는 `to`의 사진마다, `only`로 부분), `auto_sync_on`(쓰기 권한), `auto_sync_off`; 도구를 늘리지 않아 메서드 목록 상한 안).

## 편집 붙여넣기

**한 장의 편집을 여러 장에**(S-43, 라이트룸의 설정 복사·붙여넣기와 동기화): 에디터의 `widgets/put-on-photos` 하나를 홈, 편집기, 에이전트가 같이 씁니다.

- **무엇을**(`model/edits.ts`의 `Edits`): 복사한 때의 문서(`copyEdits`, 이 창에서만 지님)나 사전 설정(`editsOfPreset`). 열지 않은 작업도 문서만 읽어 복사합니다. 그 편집에 있는 부분(`syncPartsOf`)과 가지 않는 것(`doc`의 `leftBehind`: 이름 없는 픽셀의 마스크, 얼굴, 다른 사진에서 가져온 것)을 함께 지닙니다.
- **셈**(`model/made.ts`의 `madeOn`): 미리보기와 실제로 붙이는 것이 같은 함수입니다. `doc`의 `putSettings`(부분, 세기 0–200%, 그 사진의 크기와 카메라 데이터), 깊이로 흐리기의 초점은 그 사진에서 다시(`depthFocusFlow`), "밝기를 사진마다 맞추기"면 복사한 사진의 밝기(`photoLight`)에 `matchExposureFlow`.
- **노출·색온도·색조**(`doc`의 `sync-light.ts`): 사람이 보는 값으로 옮깁니다. RAW의 것은 카메라 데이터의 스톱과 옮긴 만큼을 Adjust의 값으로 읽고, 받는 사진이 RAW면 그 카메라 데이터에 도로 둡니다.
- **짝**: 부분 보정은 마스크의 맨 앞 부분이 같은 것끼리(`syncKey`: 하늘은 하늘과) n번째로 짝짓고, 보낼 수 없는 것은 보내지도 다른 사진에서 지우지도 않습니다. 자르기를 함께 붙이면 자르기부터 놓고 나머지를 그 자리에 둡니다.
- **붙이기**(`model/paste.ts`의 `pasteEdits`): 열린 사진은 편집 하나씩, 닫힌 작업은 `rewriteKeptDocument`로 문서만 고치고, 붙이는 사이 열린 것은 열린 사진으로 합니다. 그 사진을 봐야 하는 것(밝기, 초점, 열지 않은 RAW의 빛)만 `PhotoApart`로 따로 엽니다. 다 붙인 뒤 썸네일을 차례로 다시 그리고(`useRedrawn`: 격자의 작은 표시), 알림의 Undo 하나가 열린 것과 닫힌 것을 모두 되돌립니다(그 뒤에 바뀐 것은 그대로 두고 몇 장인지 말함).
- **창**(`ui/paste-dialog.tsx`, 셸이 그림, `askPaste(ids)`): 고른 사진에서 고르게 여섯 장까지 붙인 모습(누르고 있으면 전), 복사한 편집과 사전 설정(저마다 첫 사진에 걸어 본 작은 그림), 부분, 세기, 밝기 맞추기. 자르기·리터치·크기·내보내기·레이어(`ONE_PHOTOS`)는 처음에 꺼져 있습니다. 그림은 `PasteLooks`가 한 번에 하나씩, 가장 오래 기다린 것부터 그립니다.
- **따로 그리는 사진**(`features/open-photo`의 `PhotoApart`·`closedPhoto`): 열지 않고 문서를 바꿔 가며 작게 그리고 잽니다. 같은 사진을 여러 곳(크게 보기, 붙여넣기 창, 썸네일)이 동시에 그려도 원본은 하나이고, 저마다 엔진의 자기 이름으로 그려 서로 지우지 않습니다. 마지막이 놓으면 그 픽셀도 놓습니다(`holdAssets`·`letAssetsGo`).
- 시험: `packages/doc/test/photo/sync-light.test.ts`·`sync-local.test.ts`, `packages/editor/test/widgets/paste-edits.test.ts`, E2E `paste-edits*.spec.ts`, 재는 스펙 `bench/paste-edits.spec.ts`.

## 조금씩 바꾸기

**저마다 지금 값에서 조금씩**(N-26, 라이트룸의 빠른 현상): 고른 사진 모두를 같은 값으로 만드는 붙이기와 달리, 서로 다른 것은 그대로 두고 함께 움직입니다.

- **셈**(`doc`의 `photo/nudge.ts`의 `nudged`): 노출은 스톱(⅓과 1), 나머지는 그 값의 눈금(5와 20). RAW의 노출·색온도·색조는 카메라 데이터에서 움직입니다. 숨기거나 잠근 레이어의 값은 그대로 두고, 끝에 닿은 사진은 바뀌지 않은 것으로 셉니다.
- **붙이기**: 편집 붙이기와 같은 길(`putOnPhotos`에 `littleMaking`)이라 열린 것도 닫힌 작업도 됩니다. 누르는 동안 앞의 것이 돌고 있으면 그동안 누른 것이 하나로 모여 다음에 갑니다(`model/little.ts`). 창에서는 한 번씩 되돌리고(⌘Z), 닫으면 알림의 Undo 하나가 모두를 되돌립니다.
- **창**(`ui/little-panel.tsx`, `askLittle(ids)`): 사진을 가리지 않는 작은 창이고, 열어 둔 채 다른 사진을 고르면 그 사진으로 이어집니다. 홈의 D와 사진의 메뉴.
- **바로 전 사진의 편집**(`model/previous.ts`의 `pastePrevious`, ⌥⌘V): 앞에 보던 사진의 지금 편집을 묻지 않고 붙입니다. 자르기·리터치·레이어는 그 사진의 것이라 두고 옵니다.
- MCP `copy_to_all_photos`의 `action: "nudge"`와 `by`. 시험: `packages/doc/test/photo/nudge.test.ts`, E2E `files/change-little.spec.ts`.

## 내보내기

**사진을 파일로**(S-45, 라이트룸의 Export): 사진 한 장이든 백 장이든, 열었든 닫혔든, 홈·편집기·에이전트가 같은 길로 만듭니다.

- **한 번만 압축**(`entities/photo`의 `lib/finished.ts`): 파일은 모두 완성된 픽셀에서 바로 만듭니다. `finishedOf(photoId)`가 완성된 그림을 쥐고, `withFinished`가 그것을 새 사진처럼 엽니다(`renderEngine.openMade`: 사이에 파일이 없음). 그 위에 크기·선명하게·워터마크·색 공간·나누기·인코딩을 단계로 얹습니다(`doc`의 `exportSteps`). 완성된 것을 JPEG로 만든 뒤 다시 여는 길을 새로 만들지 않습니다.
- **셈**(`features/download-image`의 `lib/export-photos.ts`): `photoFiles(target, runs)`가 사진 하나를 설정마다의 파일로, `pdfOf`가 여러 장을 PDF 하나로. 대상은 열린 사진(`openTarget`)이나 닫힌 작업(창의 `targets.ts`, `closedPhoto`: 열지 않음)입니다. 사진이 자기 파일을 만드는 것(대지, 나누기, 애니메이션)은 그대로 나갑니다.
- **설정**(`doc`의 `export-settings.ts`의 `ExportSettings`): 형식, 품질·용량 한도, 비트, 색 공간, 크기, 해상도, 선명하게, 워터마크, 이름 규칙, 정보, 배율 묶음, 나누기. 준비된 것 다섯(`EXPORT_PRESETS`)과 사람의 것(`model/export-presets.ts`, 로고는 기기에 함께).
- **AVIF**: 브라우저는 AVIF를 읽기만 하고 쓰지 못합니다. 파일 워커가 libavif(@jsquash/avif, 읽을 때와 같은 버전)로 만들고(`file-worker/avif.ts`), 품질 90부터 색을 4:4:4로 둡니다. 색 공간(nclx, 또는 ICC)과 EXIF·XMP는 파일의 상자에 우리가 적습니다(`codecs/avif-file.ts`의 `avifSaying`). 인코더를 불러오지 못하면 다른 형식으로 바꾸지 않고 그 까닭을 말합니다.
- **정보**(`lib/file-info.ts`의 `withInfo`): 원본의 정보를 옮기지 않고 고른 것만 새로 씁니다. 저작권만(만든 사람과 저작권, 별점도 빼고), 쓴 글 모두, 카메라까지(`exif.ts`), 찍은 곳은 따로 켤 때만. 일련번호는 읽지도 쓰지도 않습니다. JPEG·TIFF는 XMP·IPTC·EXIF, PNG·WebP·AVIF는 XMP·EXIF, PDF는 문서에 XMP와 Info(여러 장이면 모두 같은 것만: `infoOfAll`). 카메라 정보는 작업의 기록에 없으면 원본 파일에 묻습니다(`factsOf`).
- **폴더**(플랫폼의 `SaveFolders`): 사람이 고른 폴더에만, 파일마다 다 쓴 뒤에 나타나고, 고른 폴더는 다음에도 묻지 않습니다. desktop은 `platform-desktop/main`의 `createFolderWriter`, 브라우저는 폴더를 고를 수 있는 곳만(Chromium), 없으면 다운로드(여럿은 ZIP)나 폰의 공유. 쓰지 못한 까닭은 플랫폼의 `NotSaved`(가득 참, 없어짐, 거절)로 옵니다. `FileSaver.save`도 다 쓴 뒤에 답하고, 사람이 저장 창을 취소하면 false입니다.
- **창**(`widgets/export-photos`, 셸이 그림, `askExport(ids)`): 왼쪽은 방금 만든 진짜 파일(픽셀, 용량, 이름, 확대, 누르면 워터마크가 그 자리로), 오른쪽은 사전 설정(여럿을 켜면 저마다 자기 하위 폴더; 켠 채로 고칠 수 있음), 어디에(이미 있는 파일이 몇 개인지와 새 이름·바꾸기·건너뛰기), 설정. 내보내는 일(`model/export.ts`의 `exportFiles`)은 창이 닫힌 뒤에도 이어지고 한 장씩 만들어 쓰고 놓으므로 장수가 늘어도 메모리가 늘지 않습니다. 안 된 사진은 이름과 까닭을 말하고 "다시 하기"가 그것만 같은 번호로 합니다. 멈추면 다 쓴 파일만 남습니다.
- **들어가는 길**: 홈의 사진 메뉴와 고른 것의 막대, 편집기의 내보내기(더 많은 설정…, 지난번처럼(`exportAgain`)), 둘 다 ⇧⌘E. 편집기의 빠른 칸은 오래 걸리면 지금 하는 일을 말하고 취소할 수 있습니다(파일만 만들지 않음).
- 시험: `packages/doc/test/files/export-settings.test.ts`, `packages/engine/test/codecs/avif-file.test.ts`, `packages/editor/test/features/file-info.test.ts`, 플랫폼 계약 `save-folders`, E2E `export-dialog*.spec.ts`·`engine/files/export-photos.spec.ts`·`engine/files/export-formats.spec.ts`, desktop `export-folder.spec.ts`, 재는 스펙 `bench/export-photos.spec.ts`.

## 인쇄와 책

**사진을 쪽으로**(S-46, 라이트룸의 Print·Book·Slideshow·Web과 전후 한 장): 고른 사진 여러 장이 한 창에서 인쇄, 책, 슬라이드쇼, 웹 갤러리, 전과 후, 콜라주(S-35)가 됩니다. 창에 보이는 것이 만들어지는 파일입니다.

- **셈**(`doc`): `print.ts`·`book.ts`·`slideshow.ts`·`before-after.ts`가 쪽마다 빈 쪽 위의 엔진 레이어를 만들고 `web-gallery.ts`는 파일의 글을 만듭니다. 인쇄의 배치 `all`은 모든 사진을 한 쪽에 가장 크게 놓는 격자를 장수에서 찾습니다(콘택트 시트). 책은 재단 여백(`bleed`)·묶는 쪽(`binding`)·안전선(`safe`)·한 쪽의 배치(`chosen`: 펼침은 한 자리)·표지 따로(`coverApart`)를 갖고, PDF의 쪽에 TrimBox·BleedBox를 적습니다. 전과 후는 `statePicture`가 지금 캔버스 위에 만든 처음 그림을 지금 그림 옆에 놓으므로 자르고 돌린 사진도 같은 자리입니다.
- **콜라주**(`doc`의 `collage.ts`, `collagePages`): 배치 `all`은 모든 사진을 제 비율 그대로 끝이 맞는 줄로(줄 수는 고른 전체 비율에 가장 가깝게), 나머지 열셋은 엔진 `collage` 레이어의 배치(`collagePlan`)입니다. 자리가 사진보다 적으면 여러 장이 됩니다. 간격·바깥 여백·둥근 모서리(이미지 레이어의 `radius`)·바탕. JPEG·PNG로 저장하거나 "새 사진으로"(`collagePhotos` → `putMadePhoto`), 에이전트는 `collage_photos`.
- **그리기**(`features/print-photos`): `PageMaker`가 쪽을 하나씩 그립니다. 사진은 열지 않고 닫힌 작업에서 바로 읽으며(`photoOf`), 놓일 크기로 줄인 것만 쥐고 뒤에 쓰지 않으면 놓습니다. 파일은 완성된 픽셀에서 한 번만 압축됩니다. 슬라이드는 비트맵으로 비디오에 들어갑니다.
- **창**(`widgets/export-photos`의 `pages-dialog.tsx`, 셸이 그림, `askPages(ids, kind?)`): 종류마다의 정의는 `model/page-kinds.ts`의 `kindOf` 하나입니다(이름, 값, 틀, 쪽, 파일). 새 종류는 거기와 창의 보기·설정 한 줄씩입니다. 왼쪽은 쪽(사진을 끌거나 ⌥방향키로 자리를 바꿈), 슬라이드쇼의 재생(음악, 전체 화면), 진짜로 넘어가는 갤러리이고, 오른쪽은 틀과 설정입니다. 만든 설정은 다음에도 그대로이고(`toollyst:page-last`), 내 틀은 이 기기에 둡니다(`toollyst:page-templates`). 책의 글이 안전선을 넘거나 인쇄가 150 ppi보다 거칠면 미리 말합니다.
- **인쇄**(플랫폼의 `Printer`): 쪽마다 그림 하나를 종이와 같은 크기의 `@page`에 놓고 시스템의 인쇄 창을 엽니다. 여백은 우리 쪽에만 있습니다. desktop의 main은 종이 크기를 Electron에 직접 말합니다(`electron/print.ts`: 말하지 않으면 A4).
- **여러 장에 나눠 찍기**(N-21): 인쇄의 Across sheets. 붙인 뒤의 너비와 겹치는 폭을 정하면 `doc`의 `print-pages.ts`(`tiledPages`·`sheetsOf`)가 사진 하나를 쪽마다 나누고 자르는 표시를 둡니다. 종이를 돌리는 쪽이 적으면 돌릴 수 있습니다. 에이전트는 `print_photos`의 `tiles`.
- **저장**: 여러 파일(갤러리, 표지 따로인 책, 쪽마다 JPEG)은 고른 폴더 안의 새 폴더에, 폴더를 고를 수 없으면 ZIP으로. 만드는 일은 창이 닫힌 뒤에 이어지고 멈출 수 있으며, 못 읽은 사진은 이름과 까닭을 말합니다.
- **들어가는 길**: 홈의 사진 메뉴와 편집기의 ⋯, 둘 다 ⌘P. 에이전트는 `print_photos`·`book_photos`·`slideshow_photos`·`web_gallery`·`before_after`·`collage_photos`.
- 시험: `packages/doc/test/{print,book,collage,before-after,web-gallery,slideshow}.test.ts`, `packages/engine/test/pdf/pdf.test.ts`, 플랫폼 계약 `save-folders`, E2E `pages-dialog*.spec.ts`·`engine/{print,slideshow,web-gallery}.spec.ts`, desktop `print.spec.ts`, 재는 스펙 `bench/pages.spec.ts`.
