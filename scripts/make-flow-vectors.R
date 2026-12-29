# Generate FEF25-75 (GLI-2012) and PEF (NHANES III) test vectors with rspiro.
#
# Run from the repository root:  Rscript scripts/make-flow-vectors.R
# Output: tests/vectors/rspiro-flow-vectors.csv (derived numbers only; no coefficients or tables).
# Argument conventions checked against ?pred_GLI and ?pred_NHANES3 of rspiro 0.5: height in meters, gender 1 = male and
# 2 = female, GLI-2012 ethnicity 1 to 5, NHANES III ethnicity 1 = Caucasian. rspiro gives no FEF25-75 or PEF equation for GLI Global.

suppressPackageStartupMessages(library(rspiro))

# The ages include each side of the NHANES III changes of equation (18 years in women, 20 in men).
ages    <- c(5, 7.5, 8, 12, 12.25, 15, 17.9, 18, 19.9, 20, 25, 33.4, 40, 50, 61.75, 70, 80, 90)
heights <- c(1.10, 1.30, 1.50, 1.60, 1.70, 1.80, 1.90)
grid    <- expand.grid(age = ages, height = heights, gender = 1:2)
grid    <- grid[!(grid$age >= 17 & grid$height < 1.40) & !(grid$age < 12 & grid$height > 1.70), ]

fef <- do.call(rbind, lapply(1:5, function(eth) {
  g      <- cbind(equation = "GLI2012", ethnicity = eth, param = "FEF2575", grid)
  g$pred <- pred_GLI(g$age, g$height, g$gender, eth, "FEF2575")
  g$lln  <- LLN_GLI(g$age, g$height, g$gender, eth, "FEF2575")
  g$z80  <- zscore_GLI(g$age, g$height, g$gender, eth, FEF2575 = 0.8 * g$pred)
  g
}))
pef      <- cbind(equation = "NHANES3", ethnicity = 1, param = "PEF", grid[grid$age >= 8 & grid$age <= 80, ])
pef$pred <- pred_NHANES3(pef$age, pef$height, pef$gender, 1, "PEF")
pef$lln  <- LLN_NHANES3(pef$age, pef$height, pef$gender, 1, "PEF")
pef$z80  <- NA                                                  # Hankinson 1999 gives no z-score

out <- rbind(fef, pef)
out$height_cm <- round(out$height * 100)
out <- out[, c("equation", "ethnicity", "param", "gender", "age", "height_cm", "pred", "lln", "z80")]
write.csv(out, "tests/vectors/rspiro-flow-vectors.csv", row.names = FALSE)
cat("wrote", nrow(out), "rows with rspiro", as.character(packageVersion("rspiro")), "on", R.version.string, "\n")
