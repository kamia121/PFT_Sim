suppressMessages(library(stats)); options(width = 200, digits = 3)
r <- do.call(rbind, lapply(sprintf("research/airflow-model/out/study_%d.rds", 1:4), readRDS))
r$lim <- pmax(.1, .05 * r$FVCref); r$over <- r$BEV > r$lim
k <- function(d) paste(d$id, d$E)
f <- r[r$type == "fast", ]; m <- match(k(r), k(f)); full <- f[f$E == 1, ]; mf <- match(r$id, full$id)
best <- tapply(f$FEV1, f$id, max)
r$ratio <- full$FEV1[mf] / r$FVCref
r$d <- 1000 * (r$FEV1 - f$FEV1[m]); r$doff <- 1000 * (r$FEV1_off - f$FEV1_off[m]); r$dbest <- 1000 * (r$FEV1 - best[as.character(r$id)]); r$dmax <- 1000 * (r$FEV1 - full$FEV1[mf])
r$dcomp <- r$comp1 - f$comp1[m]
n0 <- length(unique(r$id)); pef <- full$PEF; keep <- full$id[full$FEV1 / full$FVCref < .93 & full$FEV1 / full$FVCref > .2]
r <- r[r$id %in% keep, ]; full <- full[full$id %in% keep, ]; cat("lungs", n0, "kept", length(keep), "\n")
print(summary(data.frame(ratio = full$FEV1 / full$FVCref, FEV1 = full$FEV1, PEF = full$PEF, PA = full$PApeak, PAmax = full$PAmax, FVC = full$FVCref)))
r$grp <- cut(r$ratio, c(0, .5, .7, 1), c("severe <.50", "obstructed .50-.70", "normal >.70"))
q <- function(x) sprintf("%+.0f [%+.0f, %+.0f] %.0f%%>0", median(x), quantile(x, .1), quantile(x, .9), 100 * mean(x > 0))
s <- r[r$type != "fast", ]
tab <- function(s, lab) { a <- do.call(rbind, lapply(split(s, list(s$grp, s$type), drop = TRUE), function(d) data.frame(grp = d$grp[1], type = d$type[1], n = nrow(d), lungs = length(unique(d$id)), BEV = median(d$BEV), same_effort = q(d$d), no_compression = q(d$doff), vs_best_fast = q(d$dbest), vs_full_fast = q(d$dmax)))); cat("\n", lab, "\n"); print(a, row.names = FALSE) }
tab(s[s$over, ], "BEV over limit"); tab(s[!s$over, ], "BEV within limit"); tab(s[s$over & s$E == 1, ], "over limit, full effort")
o <- s[s$over, ]; cat("\nallover same-effort:", q(o$d), " off:", q(o$doff), "\ncor dFEV1 with BEV:", cor(o$d, o$BEV), " with compression change:", cor(s$d, s$dcomp), "\n")
g <- merge(f[f$E == .6, c("id", "FEV1", "PEF")], full[, c("id", "FEV1", "PEF")], by = "id"); cat("60% vs full effort, mL:", q(1000 * (g$FEV1.x - g$FEV1.y)), "\n")
b <- tapply(seq_len(nrow(f)), f$id, function(i) { z <- f[i, ][f$E[i] >= .6, ]; 1000 * (max(z$FEV1) - z$FEV1[which.max(z$PEF)]) }); b <- b[as.character(keep)]; ra <- full$FEV1 / full$FVCref
cat("Krowka-type difference, normal lungs mean mL:", mean(b[ra > .7]), " obstructed:", mean(b[ra <= .7]), "\n80 ms peak flow, over-limit:", q(1000 * (o$FEV1_80 - f$FEV1_80[match(k(o), k(f))])), "\n")
cat("max BEV of pure slow rise / limit:", max(r$BEV[r$type == "slow rise"] / r$lim[r$type == "slow rise"]), " share over:", mean(s$over[s$type == "slow rise"]), "\n")
saveRDS(r, "research/airflow-model/out/study_all.rds")
