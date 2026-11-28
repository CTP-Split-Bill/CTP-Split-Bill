# Issue 83 local OCR evidence

`r1.txt` through `r6.txt` are the raw English Tesseract output from the six
local receipt photos, captured with the same worker/settings used by the app.
They are retained as evidence of the old OCR fallback's accuracy limits; the
standard CI suite does not require this fallback to reconstruct these receipts.

## Real-photo scorecard

The baseline OCR result was compared with the expected receipt lines and
printed subtotal, tax, and total. Vision results below are the six newly saved
gateway responses in `../vision-results/`. Item names are compared without
case sensitivity; line prices remain exact. The r5 abbreviation expansion and
r6 omitted wine descriptor are documented naming discrepancies. Monetary
correctness requires item line totals, subtotal, tax, tip, and printed total
to match exactly.

| Photo | OCR items | OCR totals | Vision items | Vision totals |
|---|---|---|---|---|
| r1 | Incorrect | Incorrect | Correct | Correct |
| r2 | Incorrect | Incorrect | Correct | Correct |
| r3 | Incorrect | Incorrect | Correct | Correct |
| r4 | Incorrect | Incorrect | Correct | Correct |
| r5 | Incorrect | Incorrect | Correct, with documented abbreviation expansion | Correct |
| r6 | Incorrect | Incorrect | Correct, with documented descriptor omission | Correct |
| **Total** | **0/6** | **0/6** | **6/6** | **6/6** |

The new r5 response has the pictured `$2.99` price; it does not reproduce the
earlier spike's `$2.00` misread. The refreshed r3 response records the
handwritten `$64.29` as tip, reads tax as `$24.16`, and keeps the printed
`$257.16` total. R5’s “Chzy Bean Rice Bur” is expanded to “Chzy Bean Rice
Burrito”. R6 omits the “GLS” descriptor from “GLS - Alto Moncayo”; this is a
meaningful transcription discrepancy, though the core item is identified.
