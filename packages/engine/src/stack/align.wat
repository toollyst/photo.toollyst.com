;; The loops of lining photos up (`align.ts`), two values at a time in
;; 128-bit SIMD: the same doubles in the same order as the loops in
;; TypeScript they stand for (`align-scalar.ts` in the tests), so the same
;; results to the last bit.
;; Made into `align-wasm.ts` by `scripts/build-align-wasm.mjs`.
(module
  (memory (export "memory") 1)
  ;; A point is 32 bytes: x, y, the reference's value there and nothing
  ;; (floats), then its slopes across and down (doubles).
  ;; `out`: the six sums of steepest descent times error, the squared
  ;; errors' sum and how many points the moving picture has.
  (func (export "sums")
    (param $at i32) (param $count i32) (param $data i32) (param $width i32)
    (param $right f64) (param $bottom f64)
    (param $w0 f64) (param $w1 f64) (param $w2 f64)
    (param $w3 f64) (param $w4 f64) (param $w5 f64)
    (param $out i32)
    (local $end i32) (local $k i32) (local $seen i32)
    (local $xy1 v128) (local $xy2 v128) (local $px v128) (local $py v128)
    (local $mx v128) (local $my v128) (local $wide v128)
    (local $tx v128) (local $ty v128) (local $cells v128)
    (local $up v128) (local $down v128) (local $a v128) (local $c v128)
    (local $value v128) (local $error v128) (local $e v128) (local $slope v128)
    (local $gx v128) (local $gy v128) (local $g v128) (local $squared f64)
    (local $row i32) (local $below i32) (local $x i32) (local $next i32)
    (local $sx f64) (local $sy f64) (local $sa f64) (local $sc f64)
    (local $upper f64) (local $se f64)
    (local $vw0 v128) (local $vw1 v128) (local $vw2 v128)
    (local $vw3 v128) (local $vw4 v128) (local $vw5 v128)
    (local $vright v128) (local $vbottom v128)
    (local.set $vw0 (f64x2.splat (local.get $w0)))
    (local.set $vw1 (f64x2.splat (local.get $w1)))
    (local.set $vw2 (f64x2.splat (local.get $w2)))
    (local.set $vw3 (f64x2.splat (local.get $w3)))
    (local.set $vw4 (f64x2.splat (local.get $w4)))
    (local.set $vw5 (f64x2.splat (local.get $w5)))
    (local.set $wide (f64x2.splat (f64.convert_i32_s (local.get $width))))
    (local.set $vright (f64x2.splat (local.get $right)))
    (local.set $vbottom (f64x2.splat (local.get $bottom)))
    (local.set $end (i32.add (local.get $at) (i32.shl (local.get $count) (i32.const 5))))
    (block $done
      (loop $points
        (br_if $done (i32.ge_u (local.get $at) (local.get $end)))
        (block $one
          ;; Two, both well inside the moving picture.
          (br_if $one (i32.eq (i32.add (local.get $at) (i32.const 32)) (local.get $end)))
          (local.set $xy1 (v128.load (local.get $at)))
          (local.set $xy2 (v128.load offset=32 (local.get $at)))
          (local.set $px (f64x2.promote_low_f32x4
            (i8x16.shuffle 0 1 2 3 16 17 18 19 0 1 2 3 0 1 2 3 (local.get $xy1) (local.get $xy2))))
          (local.set $py (f64x2.promote_low_f32x4
            (i8x16.shuffle 4 5 6 7 20 21 22 23 0 1 2 3 0 1 2 3 (local.get $xy1) (local.get $xy2))))
          (local.set $mx (f64x2.add (f64x2.add
            (f64x2.mul (local.get $vw0) (local.get $px))
            (f64x2.mul (local.get $vw2) (local.get $py))) (local.get $vw4)))
          (local.set $my (f64x2.add (f64x2.add
            (f64x2.mul (local.get $vw1) (local.get $px))
            (f64x2.mul (local.get $vw3) (local.get $py))) (local.get $vw5)))
          (br_if $one (i32.eqz (i64x2.all_true (v128.and
            (v128.and
              (f64x2.ge (local.get $mx) (v128.const f64x2 0 0))
              (f64x2.ge (local.get $my) (v128.const f64x2 0 0)))
            (v128.and
              (f64x2.lt (local.get $mx) (local.get $vright))
              (f64x2.lt (local.get $my) (local.get $vbottom)))))))
          ;; The cell each is in: 2^52 added leaves a whole number in the
          ;; low bits.
          (local.set $tx (f64x2.floor (local.get $mx)))
          (local.set $ty (f64x2.floor (local.get $my)))
          (local.set $cells (f64x2.add
            (f64x2.add (f64x2.mul (local.get $ty) (local.get $wide)) (local.get $tx))
            (v128.const f64x2 4503599627370496 4503599627370496)))
          (local.set $tx (f64x2.sub (local.get $mx) (local.get $tx)))
          (local.set $ty (f64x2.sub (local.get $my) (local.get $ty)))
          (local.set $row (i32.add (local.get $data)
            (i32.shl (i32x4.extract_lane 0 (local.get $cells)) (i32.const 2))))
          (local.set $below (i32.add (local.get $data)
            (i32.shl (i32x4.extract_lane 2 (local.get $cells)) (i32.const 2))))
          (local.set $next (i32.shl (local.get $width) (i32.const 2)))
          (local.set $up (v128.load64_lane 1 (local.get $below)
            (v128.load64_zero (local.get $row))))
          (local.set $down (v128.load64_lane 1 (i32.add (local.get $below) (local.get $next))
            (v128.load64_zero (i32.add (local.get $row) (local.get $next)))))
          (local.set $a (f64x2.promote_low_f32x4
            (i8x16.shuffle 0 1 2 3 8 9 10 11 0 1 2 3 0 1 2 3 (local.get $up) (local.get $up))))
          (local.set $a (f64x2.add (local.get $a) (f64x2.mul (f64x2.sub (f64x2.promote_low_f32x4
            (i8x16.shuffle 4 5 6 7 12 13 14 15 0 1 2 3 0 1 2 3 (local.get $up) (local.get $up)))
            (local.get $a)) (local.get $tx))))
          (local.set $c (f64x2.promote_low_f32x4
            (i8x16.shuffle 0 1 2 3 8 9 10 11 0 1 2 3 0 1 2 3 (local.get $down) (local.get $down))))
          (local.set $c (f64x2.add (local.get $c) (f64x2.mul (f64x2.sub (f64x2.promote_low_f32x4
            (i8x16.shuffle 4 5 6 7 12 13 14 15 0 1 2 3 0 1 2 3 (local.get $down) (local.get $down)))
            (local.get $c)) (local.get $tx))))
          (local.set $value (f64x2.add (local.get $a)
            (f64x2.mul (f64x2.sub (local.get $c) (local.get $a)) (local.get $ty))))
          (br_if $one (i32.eqz (i64x2.all_true (f64x2.eq (local.get $value) (local.get $value)))))
          (local.set $error (f64x2.sub (local.get $value) (f64x2.promote_low_f32x4
            (i8x16.shuffle 8 9 10 11 24 25 26 27 0 1 2 3 0 1 2 3 (local.get $xy1) (local.get $xy2)))))
          ;; The first point's, then the second's: the points' order.
          (local.set $slope (v128.load offset=16 (local.get $at)))
          (local.set $e (i8x16.shuffle 0 1 2 3 4 5 6 7 0 1 2 3 4 5 6 7 (local.get $error) (local.get $error)))
          (local.set $gx (f64x2.add (local.get $gx) (f64x2.mul (f64x2.mul (local.get $slope)
            (i8x16.shuffle 0 1 2 3 4 5 6 7 0 1 2 3 4 5 6 7 (local.get $px) (local.get $px))) (local.get $e))))
          (local.set $gy (f64x2.add (local.get $gy) (f64x2.mul (f64x2.mul (local.get $slope)
            (i8x16.shuffle 0 1 2 3 4 5 6 7 0 1 2 3 4 5 6 7 (local.get $py) (local.get $py))) (local.get $e))))
          (local.set $g (f64x2.add (local.get $g) (f64x2.mul (local.get $slope) (local.get $e))))
          (local.set $slope (v128.load offset=48 (local.get $at)))
          (local.set $e (i8x16.shuffle 8 9 10 11 12 13 14 15 8 9 10 11 12 13 14 15 (local.get $error) (local.get $error)))
          (local.set $gx (f64x2.add (local.get $gx) (f64x2.mul (f64x2.mul (local.get $slope)
            (i8x16.shuffle 8 9 10 11 12 13 14 15 8 9 10 11 12 13 14 15 (local.get $px) (local.get $px))) (local.get $e))))
          (local.set $gy (f64x2.add (local.get $gy) (f64x2.mul (f64x2.mul (local.get $slope)
            (i8x16.shuffle 8 9 10 11 12 13 14 15 8 9 10 11 12 13 14 15 (local.get $py) (local.get $py))) (local.get $e))))
          (local.set $g (f64x2.add (local.get $g) (f64x2.mul (local.get $slope) (local.get $e))))
          (local.set $error (f64x2.mul (local.get $error) (local.get $error)))
          (local.set $squared (f64.add (f64.add (local.get $squared)
            (f64x2.extract_lane 0 (local.get $error))) (f64x2.extract_lane 1 (local.get $error))))
          (local.set $seen (i32.add (local.get $seen) (i32.const 2)))
          (local.set $at (i32.add (local.get $at) (i32.const 64)))
          (br $points))
        ;; One: at an edge, past it, or the last.
        (block $past
          (local.set $sx (f64.promote_f32 (f32.load (local.get $at))))
          (local.set $sy (f64.promote_f32 (f32.load offset=4 (local.get $at))))
          (local.set $px (f64x2.splat (local.get $sx)))
          (local.set $py (f64x2.splat (local.get $sy)))
          (local.set $sa (f64.add (f64.add
            (f64.mul (local.get $w0) (local.get $sx))
            (f64.mul (local.get $w2) (local.get $sy))) (local.get $w4)))
          (local.set $sc (f64.add (f64.add
            (f64.mul (local.get $w1) (local.get $sx))
            (f64.mul (local.get $w3) (local.get $sy))) (local.get $w5)))
          (br_if $past (i32.eqz (i32.and
            (i32.and (f64.ge (local.get $sa) (f64.const 0)) (f64.ge (local.get $sc) (f64.const 0)))
            (i32.and (f64.le (local.get $sa) (local.get $right)) (f64.le (local.get $sc) (local.get $bottom))))))
          (local.set $x (i32.trunc_sat_f64_s (local.get $sa)))
          (local.set $row (i32.trunc_sat_f64_s (local.get $sc)))
          (local.set $sx (f64.sub (local.get $sa) (f64.convert_i32_s (local.get $x))))
          (local.set $sy (f64.sub (local.get $sc) (f64.convert_i32_s (local.get $row))))
          ;; The cell across and the row below, none past the edge.
          (local.set $next (i32.shl (f64.lt (f64.convert_i32_s (local.get $x)) (local.get $right)) (i32.const 2)))
          (local.set $below (select (i32.shl (local.get $width) (i32.const 2)) (i32.const 0)
            (f64.lt (f64.convert_i32_s (local.get $row)) (local.get $bottom))))
          (local.set $row (i32.add (local.get $data) (i32.shl (i32.add
            (i32.mul (local.get $row) (local.get $width)) (local.get $x)) (i32.const 2))))
          (local.set $below (i32.add (local.get $row) (local.get $below)))
          (local.set $sa (f64.promote_f32 (f32.load (local.get $row))))
          (local.set $sc (f64.promote_f32 (f32.load (local.get $below))))
          (local.set $upper (f64.add (local.get $sa) (f64.mul (f64.sub
            (f64.promote_f32 (f32.load (i32.add (local.get $row) (local.get $next))))
            (local.get $sa)) (local.get $sx))))
          (local.set $sc (f64.add (local.get $sc) (f64.mul (f64.sub
            (f64.promote_f32 (f32.load (i32.add (local.get $below) (local.get $next))))
            (local.get $sc)) (local.get $sx))))
          (local.set $se (f64.add (local.get $upper)
            (f64.mul (f64.sub (local.get $sc) (local.get $upper)) (local.get $sy))))
          (br_if $past (f64.ne (local.get $se) (local.get $se)))
          (local.set $se (f64.sub (local.get $se) (f64.promote_f32 (f32.load offset=8 (local.get $at)))))
          (local.set $e (f64x2.splat (local.get $se)))
          (local.set $slope (v128.load offset=16 (local.get $at)))
          (local.set $gx (f64x2.add (local.get $gx) (f64x2.mul (f64x2.mul (local.get $slope) (local.get $px)) (local.get $e))))
          (local.set $gy (f64x2.add (local.get $gy) (f64x2.mul (f64x2.mul (local.get $slope) (local.get $py)) (local.get $e))))
          (local.set $g (f64x2.add (local.get $g) (f64x2.mul (local.get $slope) (local.get $e))))
          (local.set $squared (f64.add (local.get $squared) (f64.mul (local.get $se) (local.get $se))))
          (local.set $seen (i32.add (local.get $seen) (i32.const 1))))
        (local.set $at (i32.add (local.get $at) (i32.const 32)))
        (br $points)))
    (v128.store (local.get $out) (local.get $gx))
    (v128.store offset=16 (local.get $out) (local.get $gy))
    (v128.store offset=32 (local.get $out) (local.get $g))
    (f64.store offset=48 (local.get $out) (local.get $squared))
    (f64.store offset=56 (local.get $out) (f64.convert_i32_s (local.get $seen))))

  ;; Edges of a gray picture (`edgesOf`): each pixel's gradient, then all
  ;; over their mean, added in the pixels' order.
  (func (export "edges")
    (param $gray i32) (param $width i32) (param $height i32) (param $out i32)
    (local $x i32) (local $y i32) (local $last i32) (local $row i32)
    (local $up i32) (local $down i32) (local $at i32) (local $end i32)
    (local $sum f64) (local $sx f64) (local $sy f64)
    (local $dx v128) (local $dy v128)
    (local.set $last (i32.sub (local.get $width) (i32.const 1)))
    (local.set $at (local.get $out))
    (local.set $row (local.get $gray))
    (loop $rows
      (local.set $up (select (local.get $row)
        (i32.sub (local.get $row) (i32.shl (local.get $width) (i32.const 2)))
        (i32.eqz (local.get $y))))
      (local.set $down (select
        (i32.add (local.get $row) (i32.shl (local.get $width) (i32.const 2)))
        (local.get $row)
        (i32.lt_s (local.get $y) (i32.sub (local.get $height) (i32.const 1)))))
      (local.set $x (i32.const 0))
      (loop $cells
        (block $told
          (block $one
            ;; Two, neither at the row's ends.
            (br_if $one (i32.eqz (local.get $x)))
            (br_if $one (i32.ge_s (i32.add (local.get $x) (i32.const 2)) (local.get $width)))
            (local.set $dx (f64x2.sub
              (f64x2.promote_low_f32x4 (v128.load64_zero offset=4 (local.get $row)))
              (f64x2.promote_low_f32x4 (v128.load64_zero (i32.sub (local.get $row) (i32.const 4))))))
            (local.set $dy (f64x2.sub
              (f64x2.promote_low_f32x4 (v128.load64_zero (local.get $down)))
              (f64x2.promote_low_f32x4 (v128.load64_zero (local.get $up)))))
            (local.set $dx (f64x2.sqrt (f64x2.add
              (f64x2.mul (local.get $dx) (local.get $dx))
              (f64x2.mul (local.get $dy) (local.get $dy)))))
            (v128.store64_lane 0 (local.get $at) (f32x4.demote_f64x2_zero (local.get $dx)))
            (local.set $sum (f64.add (f64.add (local.get $sum)
              (f64x2.extract_lane 0 (local.get $dx))) (f64x2.extract_lane 1 (local.get $dx))))
            (local.set $row (i32.add (local.get $row) (i32.const 8)))
            (local.set $up (i32.add (local.get $up) (i32.const 8)))
            (local.set $down (i32.add (local.get $down) (i32.const 8)))
            (local.set $at (i32.add (local.get $at) (i32.const 8)))
            (local.set $x (i32.add (local.get $x) (i32.const 2)))
            (br $told))
          (local.set $sx (f64.sub
            (f64.promote_f32 (f32.load (i32.add (local.get $row)
              (i32.shl (i32.lt_s (local.get $x) (local.get $last)) (i32.const 2)))))
            (f64.promote_f32 (f32.load (i32.sub (local.get $row)
              (i32.shl (i32.gt_s (local.get $x) (i32.const 0)) (i32.const 2)))))))
          (local.set $sy (f64.sub
            (f64.promote_f32 (f32.load (local.get $down)))
            (f64.promote_f32 (f32.load (local.get $up)))))
          (local.set $sx (f64.sqrt (f64.add
            (f64.mul (local.get $sx) (local.get $sx))
            (f64.mul (local.get $sy) (local.get $sy)))))
          (f32.store (local.get $at) (f32.demote_f64 (local.get $sx)))
          (local.set $sum (f64.add (local.get $sum) (local.get $sx)))
          (local.set $row (i32.add (local.get $row) (i32.const 4)))
          (local.set $up (i32.add (local.get $up) (i32.const 4)))
          (local.set $down (i32.add (local.get $down) (i32.const 4)))
          (local.set $at (i32.add (local.get $at) (i32.const 4)))
          (local.set $x (i32.add (local.get $x) (i32.const 1))))
        (br_if $cells (i32.lt_s (local.get $x) (local.get $width))))
      (local.set $y (i32.add (local.get $y) (i32.const 1)))
      (br_if $rows (i32.lt_s (local.get $y) (local.get $height))))
    (local.set $sum (f64.div (local.get $sum)
      (f64.convert_i32_s (i32.mul (local.get $width) (local.get $height)))))
    ;; A picture without an edge (or not a number) stays as it is.
    (if (f64.eq (local.get $sum) (f64.const 0)) (then (return)))
    (if (f64.ne (local.get $sum) (local.get $sum)) (then (return)))
    (local.set $dy (f64x2.splat (local.get $sum)))
    (local.set $end (local.get $at))
    (local.set $at (local.get $out))
    ;; Past an odd picture's end the cell after it is written, never read.
    (loop $mean
      (v128.store64_lane 0 (local.get $at) (f32x4.demote_f64x2_zero (f64x2.div
        (f64x2.promote_low_f32x4 (v128.load64_zero (local.get $at))) (local.get $dy))))
      (local.set $at (i32.add (local.get $at) (i32.const 8)))
      (br_if $mean (i32.lt_u (local.get $at) (local.get $end)))))

  ;; Half a picture's size (`pyramid.ts`'s `reduce` of one value a pixel):
  ;; across into `rows` (a row of the half for each of the picture's), then
  ;; down into `out`, the five taps added in their order.
  (func (export "reduce")
    (param $data i32) (param $width i32) (param $height i32)
    (param $rows i32) (param $out i32)
    (local $half i32) (local $tall i32) (local $x i32) (local $y i32)
    (local $last i32) (local $at i32) (local $wide i32)
    (local $a i32) (local $b i32) (local $c i32) (local $d i32) (local $e i32)
    (local $v v128) (local $u v128)
    (local $k0 v128) (local $k1 v128) (local $k2 v128)
    (local.set $k0 (v128.const f64x2 0.0625 0.0625))
    (local.set $k1 (v128.const f64x2 0.25 0.25))
    (local.set $k2 (v128.const f64x2 0.375 0.375))
    (local.set $half (i32.shr_u (i32.add (local.get $width) (i32.const 1)) (i32.const 1)))
    (local.set $tall (i32.shr_u (i32.add (local.get $height) (i32.const 1)) (i32.const 1)))
    (local.set $last (i32.sub (local.get $width) (i32.const 1)))
    (local.set $at (local.get $rows))
    (loop $across
      (local.set $x (i32.const 0))
      (loop $cells
        (block $told
          (block $one
            (br_if $one (i32.eqz (local.get $x)))
            (br_if $one (i32.gt_s (i32.add (local.get $x) (i32.const 4)) (local.get $last)))
            (local.set $a (i32.add (local.get $data) (i32.shl (local.get $x) (i32.const 2))))
            (local.set $v (v128.load (i32.sub (local.get $a) (i32.const 8))))
            (local.set $u (v128.load offset=8 (local.get $a)))
            (v128.store64_lane 0 (local.get $at) (f32x4.demote_f64x2_zero
              (f64x2.add (f64x2.add (f64x2.add (f64x2.add
                (f64x2.mul (local.get $k0) (f64x2.promote_low_f32x4
                  (i8x16.shuffle 0 1 2 3 8 9 10 11 0 1 2 3 0 1 2 3 (local.get $v) (local.get $u))))
                (f64x2.mul (local.get $k1) (f64x2.promote_low_f32x4
                  (i8x16.shuffle 4 5 6 7 12 13 14 15 0 1 2 3 0 1 2 3 (local.get $v) (local.get $u)))))
                (f64x2.mul (local.get $k2) (f64x2.promote_low_f32x4
                  (i8x16.shuffle 8 9 10 11 16 17 18 19 0 1 2 3 0 1 2 3 (local.get $v) (local.get $u)))))
                (f64x2.mul (local.get $k1) (f64x2.promote_low_f32x4
                  (i8x16.shuffle 12 13 14 15 20 21 22 23 0 1 2 3 0 1 2 3 (local.get $v) (local.get $u)))))
                (f64x2.mul (local.get $k0) (f64x2.promote_low_f32x4
                  (i8x16.shuffle 16 17 18 19 24 25 26 27 0 1 2 3 0 1 2 3 (local.get $v) (local.get $u)))))))
            (local.set $at (i32.add (local.get $at) (i32.const 8)))
            (local.set $x (i32.add (local.get $x) (i32.const 4)))
            (br $told))
          (f32.store (local.get $at) (f32.demote_f64
            (f64.add (f64.add (f64.add (f64.add
              (f64.mul (f64.const 0.0625) (call $cell (local.get $data) (i32.sub (local.get $x) (i32.const 2)) (local.get $last)))
              (f64.mul (f64.const 0.25) (call $cell (local.get $data) (i32.sub (local.get $x) (i32.const 1)) (local.get $last))))
              (f64.mul (f64.const 0.375) (call $cell (local.get $data) (local.get $x) (local.get $last))))
              (f64.mul (f64.const 0.25) (call $cell (local.get $data) (i32.add (local.get $x) (i32.const 1)) (local.get $last))))
              (f64.mul (f64.const 0.0625) (call $cell (local.get $data) (i32.add (local.get $x) (i32.const 2)) (local.get $last))))))
          (local.set $at (i32.add (local.get $at) (i32.const 4)))
          (local.set $x (i32.add (local.get $x) (i32.const 2))))
        (br_if $cells (i32.lt_s (local.get $x) (local.get $width))))
      (local.set $data (i32.add (local.get $data) (i32.shl (local.get $width) (i32.const 2))))
      (local.set $y (i32.add (local.get $y) (i32.const 1)))
      (br_if $across (i32.lt_s (local.get $y) (local.get $height))))
    (local.set $wide (i32.shl (local.get $half) (i32.const 2)))
    (local.set $last (i32.sub (local.get $height) (i32.const 1)))
    (local.set $y (i32.const 0))
    (loop $halves
      (local.set $at (i32.shl (local.get $y) (i32.const 1)))
      (local.set $a (call $row (local.get $rows) (i32.sub (local.get $at) (i32.const 2)) (local.get $last) (local.get $wide)))
      (local.set $b (call $row (local.get $rows) (i32.sub (local.get $at) (i32.const 1)) (local.get $last) (local.get $wide)))
      (local.set $c (call $row (local.get $rows) (local.get $at) (local.get $last) (local.get $wide)))
      (local.set $d (call $row (local.get $rows) (i32.add (local.get $at) (i32.const 1)) (local.get $last) (local.get $wide)))
      (local.set $e (call $row (local.get $rows) (i32.add (local.get $at) (i32.const 2)) (local.get $last) (local.get $wide)))
      (local.set $x (i32.const 0))
      ;; Past an odd row's end the cell after it is written, then written
      ;; right as the next row's first.
      (loop $cells
        (v128.store64_lane 0 (i32.add (local.get $out) (local.get $x)) (f32x4.demote_f64x2_zero
          (f64x2.add (f64x2.add (f64x2.add (f64x2.add
            (f64x2.mul (local.get $k0) (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $a) (local.get $x)))))
            (f64x2.mul (local.get $k1) (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $b) (local.get $x))))))
            (f64x2.mul (local.get $k2) (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $c) (local.get $x))))))
            (f64x2.mul (local.get $k1) (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $d) (local.get $x))))))
            (f64x2.mul (local.get $k0) (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $e) (local.get $x))))))))
        (local.set $x (i32.add (local.get $x) (i32.const 8)))
        (br_if $cells (i32.lt_s (local.get $x) (local.get $wide))))
      (local.set $out (i32.add (local.get $out) (local.get $wide)))
      (local.set $y (i32.add (local.get $y) (i32.const 1)))
      (br_if $halves (i32.lt_s (local.get $y) (local.get $tall)))))

  ;; `v` within 0 to `last`.
  (func $within (param $v i32) (param $last i32) (result i32)
    (if (i32.lt_s (local.get $v) (i32.const 0)) (then (return (i32.const 0))))
    (select (local.get $v) (local.get $last) (i32.lt_s (local.get $v) (local.get $last))))
  (func $cell (param $at i32) (param $x i32) (param $last i32) (result f64)
    (f64.promote_f32 (f32.load (i32.add (local.get $at)
      (i32.shl (call $within (local.get $x) (local.get $last)) (i32.const 2))))))
  (func $row (param $at i32) (param $y i32) (param $last i32) (param $wide i32) (result i32)
    (i32.add (local.get $at) (i32.mul (call $within (local.get $y) (local.get $last)) (local.get $wide))))
)
