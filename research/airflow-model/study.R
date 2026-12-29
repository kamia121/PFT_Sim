# Slow-start study: many lungs, each blown with the same set of starts, with and without gas compression.
# Usage: Rscript study.R <chunk> <lungs per chunk>
source("research/airflow-model/airway_model.R"); source("research/airflow-model/lungs.R")
dir.create("research/airflow-model/out", showWarnings = FALSE)
arg <- as.integer(commandArgs(TRUE)); set.seed(100 + arg[1])
u <- function(a, b) runif(1, a, b)
starts <- rbind(
  data.frame(type = "fast",  E = c(1, .8, .6, .45, .3), tau = .05, lead = 0, leak = 0),
  expand.grid(type = "slow rise", E = c(1, .6), tau = c(.1, .15, .2, .3, .45, .7), lead = 0, leak = 0),
  expand.grid(type = "hesitation", E = c(1, .6), tau = .05, lead = c(.15, .3, .6, 1), leak = c(.05, .12, .25, .5)))
one <- function(id) {
  d <- list(size = u(.72, 1.15), centre = u(1.5, 2.3), mid = u(1, 1.6), per = u(.85, 1.25), narrow = exp(u(log(.3), 0)), emph = if (runif(1) < .35) u(.2, 1) else 0,
            CEf = u(.85, 1.2), bern = u(0, 1), Ku = u(.015, .05), ftrach = u(0, 1), P0 = u(13, 30), vmax = u(20, 45), hill = u(.25, .6), Rt = u(.05, .3))
  L <- base; e <- d$emph; x <- pmax(1 - d$narrow, e)
  L <- modifyList(L, list(TLC = 7.5 + 1.1 * e, Vm = 7.9 + 1.4 * e, V0 = 2.2 + e, CE = 2.8 * d$CEf + 1.8 * e, Vtr = 5 + 1.8 * e, Vmin = 1.5 + 2 * x, RVref = 1.9 + 2 * x, Vcw = 5.2 + 1.4 * e))
  for (k in c("TLC", "Vm", "V0", "CE", "Vtr", "Vmin", "RVref", "Vcw", "Ccw")) L[[k]] <- L[[k]] * d$size
  L$airway$Am <- L$airway$Am * d$size^(2 / 3); L$airway$L <- L$airway$L * d$size^(1 / 3)
  L <- narrow(narrow(narrow(L, 0:3, d$centre), 4:8, d$mid * d$narrow^.8), 9:23, d$per * d$narrow)
  L$P0 <- d$P0; L$vmax <- d$vmax * d$size; L$hill <- d$hill; L$Rt <- d$Rt
  tb <- flow_table(L, modifyList(OPT, list(bern = d$bern, Ku = d$Ku, ftrach = d$ftrach, steps = 10)), nV = 36, nP = 56)
  F <- simulate(L, tb, starts[1:2, -1], dt = 2e-3, tmax = 12)$FVC[1]
  a <- simulate(L, tb, starts[, -1], TRUE, tmax = 3.4, dt = 1e-3); b <- simulate(L, tb, starts[, -1], FALSE, tmax = 3.4, dt = 2e-3)
  cbind(id = id, as.data.frame(d), TLC = L$TLC, FVCref = F, type = starts$type, a[, setdiff(names(a), "FVC")], FEV1_off = b$FEV1, PEF_off = b$PEF, BEV_off = b$BEV)
}
r <- do.call(rbind, lapply(seq_len(arg[2]), function(i) tryCatch(one(arg[1] * 1000 + i), error = function(e) { message(i, " ", conditionMessage(e)); NULL })))
saveRDS(r, sprintf("research/airflow-model/out/study_%d.rds", arg[1]))
