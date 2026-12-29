# Within-person comparison of slow and prompt blows, NHANES 2011-12. See PLAN.md. Usage: Rscript analyse.R blows.csv
d <- read.csv(commandArgs(TRUE)[1]); set.seed(1)
d <- d[trimws(d$SPATTYPE) == "Pre" & d$ok == "True" & d$cough == "False", ]
q <- function(x) sprintf("%.0f (%.0f to %.0f)", median(x), quantile(x, .1), quantile(x, .9))
boot <- function(x, f = median) { b <- replicate(2000, f(sample(x, replace = TRUE))); sprintf("%.0f [%.0f, %.0f]", f(x), quantile(b, .025), quantile(b, .975)) }
pairs <- function(d, lim, fvcband = NULL) {
  d$slow <- d$bev > pmax(lim, .05 * d$fvc)
  s <- split(d, d$SEQN)
  r <- lapply(s, function(p) {
    a <- p[!p$slow, ]; b <- p[p$slow, ]
    if (!is.null(fvcband)) b <- b[abs(b$fvc / mean(a$fvc) - 1) <= fvcband, ]
    if (nrow(a) < 2 || !nrow(b)) return(NULL)
    best <- c(a$fev1, b$fev1)
    data.frame(id = p$SEQN[1], n = nrow(b), dfev1 = 1000 * (mean(b$fev1) - mean(a$fev1)), pct = 100 * (mean(b$fev1) / mean(a$fev1) - 1),
      dfvc = 1000 * (mean(b$fvc) - mean(a$fvc)), dpef = 100 * (mean(b$pef) / mean(a$pef) - 1), dbev = 1000 * (mean(b$bev) - mean(a$bev)),
      ratio = max(a$fev1) / max(a$fvc), top = which.max(best) > nrow(a), chance = nrow(b) / length(best), over = 1000 * (max(b$fev1) - max(a$fev1)))
  })
  do.call(rbind, r)
}
show <- function(x, name) if (!is.null(x) && nrow(x) > 9) cat(sprintf("%-34s n=%4d slow blows=%4d | dFEV1 mL median [CI] %s, mean %s, 10-90th %s | %% %.1f | up %.0f%% | dFVC %.0f | dPEF %.0f%% | dBEV %.0f | slow is largest %.0f%% vs chance %.0f%% | exceeds best by >50 mL %.0f%%, >150 %.0f%%\n",
  name, nrow(x), sum(x$n), boot(x$dfev1), boot(x$dfev1, mean), q(x$dfev1), median(x$pct), 100 * mean(x$dfev1 > 0), median(x$dfvc), median(x$dpef), median(x$dbev), 100 * mean(x$top), 100 * mean(x$chance), 100 * mean(x$over > 50), 100 * mean(x$over > 150)))
ad <- d[d$RIDAGEYR >= 18, ]
P <- pairs(ad, .1); show(P, "adults, primary")
M <- pairs(ad, .1, .05); show(M, "adults, FVC within 5%")
for (z in list(P, M)) { show(z[z$ratio > .7, ], " ratio >0.70"); show(z[z$ratio <= .7 & z$ratio >= .5, ], " ratio 0.50-0.70"); show(z[z$ratio < .5, ], " ratio <0.50") }
show(pairs(ad, .15), "adults, 0.150 L limit"); show(pairs(ad, .15, .05), "adults, 0.150 L, FVC within 5%")
show(pairs(d[d$RIDAGEYR < 18, ], .1), "ages 6-17"); show(pairs(d[d$RIDAGEYR < 18, ], .1, .05), "ages 6-17, FVC within 5%")
# person fixed effects: demean within person; blow number entered as a factor; clustered standard errors
fe <- function(d, xs, name) {
  d <- d[d$SEQN %in% names(which(table(d$SEQN) >= 3)), ]
  X <- cbind(sapply(xs, function(v) d[[v]]), sapply(2:6, function(k) as.numeric(pmin(d$SPAMANU, 6) == k)))
  dm <- function(v) v - ave(v, d$SEQN); X <- apply(X, 2, dm); y <- dm(1000 * d$fev1)
  XtX <- solve(crossprod(X)); b <- XtX %*% crossprod(X, y); e <- as.vector(y - X %*% b)
  S <- rowsum(X * e, d$SEQN); se <- sqrt(diag(XtX %*% crossprod(S) %*% XtX))
  i <- seq_along(xs); cat(name, ":", paste(sprintf("%s %.1f [%.1f, %.1f]", xs, b[i], b[i] - 1.96 * se[i], b[i] + 1.96 * se[i]), collapse = "; "), " blows", nrow(d), "\n")
}
ad$bev50 <- ad$bev / .05; ad$pef1 <- ad$pef; ad$fvc100 <- ad$fvc / .1
fe(ad, "bev50", "FEV1 mL per 50 mL BEV"); fe(ad, c("bev50", "fvc100"), " + FVC per 100 mL"); fe(ad, c("bev50", "fvc100", "pef1"), " + FVC, PEF per L/s")
r <- ave(ad$fev1, ad$SEQN, FUN = max) / ave(ad$fvc, ad$SEQN, FUN = max)
fe(ad[r < .7, ], c("bev50", "fvc100"), " ratio<0.70 + FVC"); fe(ad[r >= .7, ], c("bev50", "fvc100"), " ratio>=0.70 + FVC")
# BEV dose, primary pairs
ad$x <- ad$bev / pmax(.1, .05 * ad$fvc)
for (k in list(c(1, 1.25), c(1.25, 1.75), c(1.75, 20))) { e <- ad[ad$x <= 1 | (ad$x > k[1] & ad$x <= k[2]), ]; show(pairs(e, .1), sprintf("BEV %.2f-%.2f x limit", k[1], k[2])); show(pairs(e, .1, .05), "   FVC within 5%") }
cat("\nExploratory, added after the primary result\n")
# FEV1 against BEV in bands, person and blow-number effects, FVC adjusted; reference band 0.4-0.6 of the limit
bands <- cut(ad$x, c(-Inf, .4, .6, .8, 1, 1.25, 1.75, Inf), labels = c("b<0.4", "ref", "b0.6-0.8", "b0.8-1", "b1-1.25", "b1.25-1.75", "b>1.75"))
v <- setdiff(levels(bands), "ref"); for (k in v) ad[[k]] <- as.numeric(bands == k)
cat("n by band:", paste(levels(bands), table(bands)), "\n")
fe(ad, v, "bands"); fe(ad, c(v, "fvc100"), "bands + FVC")
fe(ad, c("bev50", "pef1"), "FEV1 per 50 mL BEV + PEF")
u <- ad[ad$x > 1, ]; cat("slow blows, BEV / limit quantiles 10,50,90:", round(quantile(u$x, c(.1, .5, .9)), 2), " share of blows", round(mean(ad$x > 1), 3), "\n")
A <- P[P$ratio < .7, ]; cat("PEF change, ratio<0.70: 10,50,90", round(quantile(A$dpef, c(.1, .5, .9))), " ratio>=0.70", round(quantile(P$dpef[P$ratio >= .7], c(.1, .5, .9))), "\n")
cat("spread of FEV1 among prompt blows, median within-person SD mL:", round(median(tapply(ad$fev1[ad$x <= 1], ad$SEQN[ad$x <= 1], sd), na.rm = TRUE) * 1000), "\n")
