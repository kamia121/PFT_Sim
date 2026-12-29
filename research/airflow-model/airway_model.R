# ------------------------------------------------------------------------------
# Forced expiration through a collapsible airway tree, coupled to a lung whose gas can be compressed.
#
# Airways : Weibel's symmetric tree with Lambert's pressure-area curves, as tabulated by
#           Polak & Lutchen 2003 (doi 10.1114/1.1588651, Table 1; equations 2, 4, 5 and 7).
# Recoil  : linear-exponential pressure-volume curve (the same paper, equation 3).
# Lung gas: Boyle's law. Units: kPa, L, s; areas mm2 and lengths mm in the table, SI inside tree_exit().
# The chest-wall and muscle description, the upper-airway term and all lung-specific values are choices of this study.
# ------------------------------------------------------------------------------

AIRWAY <- data.frame(
  gen = 0:23,
  Am  = c(267,123,57.9,27.2,17.6,10.1,7.09,4.64,3.11,2.14,1.52,1.09,0.805,0.609,0.475,0.379,0.310,0.258,0.222,0.196,0.177,0.163,0.155,0.151),
  L   = c(120,32.8,13.1,5.22,8.73,7.35,6.19,5.23,4.41,3.72,3.14,2.65,2.23,1.88,1.59,1.34,1.13,0.955,0.804,0.679,0.573,0.484,0.408,0.344),
  a0  = c(0.882,0.882,0.686,0.546,0.428,0.337,0.265,0.208,0.164,0.129,0.102,0.0800,0.0630,0.0490,0.0390,0.0310,0.0240,0.0200,0.0149,0.0118,0.00925,0.00728,0.00573,0.00451),
  a0p = c(0.110,0.110,0.510,0.810,1.00,1.25,1.42,1.59,1.74,1.84,1.94,2.06,2.18,2.26,2.33,2.39,2.43,2.55,2.62,2.69,2.75,2.80,2.86,2.91),
  # Table 1 lists n1 by Horsfield order; where a Weibel generation has two orders the first of the two is used
  n1  = c(0.5,0.5,0.6,0.7,0.7,0.8,0.9,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1),
  n2  = c(10,10,10,10,10,10,10,10,10,10,10,9,8,8,8,7,7,7,7,6,6,6,6,6))

RHO <- 1.12      # kg/m3, gas at body temperature, saturated
MU  <- 1.9e-5    # Pa s
PB  <- 95        # kPa, dry gas pressure (101.3 - 6.3)
VT_TISSUE <- 0.9 # L

# Pressure-area curve: area (m2) and its slope (m2/Pa) at transmural pressure p (kPa)
tube <- function(p, g) {
  P1 <- g$a0 * g$n1 / g$a0p; P2 <- -g$n2 * (1 - g$a0) / g$a0p
  neg <- p < 0
  a <- ifelse(neg, g$a0 * (1 - pmin(p, 0) / P1)^(-g$n1), 1 - (1 - g$a0) * (1 - pmax(p, 0) / P2)^(-g$n2))
  d <- ifelse(neg, g$a0 * g$n1 / P1 * (1 - pmin(p, 0) / P1)^(-g$n1 - 1), -(1 - g$a0) * g$n2 / P2 * (1 - pmax(p, 0) / P2)^(-g$n2 - 1))
  list(A = a * g$Am * 1e-6, dA = d * g$Am * 1e-6 / 1000)
}

pst <- function(V, L) ifelse(V <= L$Vtr, (V - L$V0) / L$CE,
  (L$Vm - L$Vtr) / L$CE * log((L$Vm - L$Vtr) / pmax(L$Vm - V, 1e-6)) + (L$Vtr - L$V0) / L$CE)

# Transmural pressure at the end of the intrathoracic airways for flow Q (L/s) at lung volume V; NA when flow exceeds the limit
tree_exit <- function(V, Q, L, opt) {
  n <- max(length(V), length(Q)); V <- rep_len(V, n); Q <- rep_len(Q, n)
  p <- pst(V, L); ok <- rep(TRUE, n); up <- rep(0, n)
  len <- ((VT_TISSUE + V) / (VT_TISSUE + L$RVref))^(1 / 3)
  choke <- rep(NA_integer_, n)
  for (i in 24:1) {
    g <- L$airway[i, ]; q <- Q * 1e-3 / 2^g$gen
    if (opt$bern > 0 && i < 24) {                       # convective acceleration at the junction
      H <- p + opt$bern * up; x <- H
      for (k in 1:14) {
        t <- tube(x, g); ke <- 0.5 * RHO * (q / t$A)^2 / 1000; S2 <- RHO * q^2 / t$A^3 * t$dA
        x <- x - ifelse(ok & S2 < 1, (x + opt$bern * ke - H) / pmax(1 - opt$bern * S2, 0.02), 0)
      }
      t <- tube(x, g); ke <- 0.5 * RHO * (q / t$A)^2 / 1000; S2 <- RHO * q^2 / t$A^3 * t$dA
      bad <- ok & (S2 >= 1 | abs(x + opt$bern * ke - H) > 0.005)
      choke[bad] <- g$gen; ok <- ok & !bad; p <- ifelse(ok, x, p)
    }
    ns <- if (g$gen <= 8) opt$steps else ceiling(opt$steps / 3)
    h <- len * g$L * 1e-3 / ns * (if (g$gen == 0) opt$ftrach else 1)
    slope <- function(p) {
      t <- tube(p, g); Re <- 2 * RHO * q / (MU * sqrt(pi * t$A))
      f <- (1.5 + 0.0035 * Re) * 8 * pi * MU * q / t$A^2
      S2 <- RHO * q^2 / t$A^3 * t$dA
      list(d = -f / pmax(1 - S2, 0.02) / 1000, S2 = S2)
    }
    for (s in seq_len(ns)) {
      k1 <- slope(p); k2 <- slope(p + h / 2 * k1$d); k3 <- slope(p + h / 2 * k2$d); k4 <- slope(p + h * k3$d)
      bad <- ok & (pmax(k1$S2, k4$S2) >= 0.98 | !is.finite(k4$d))
      choke[bad] <- g$gen; ok <- ok & !bad
      p <- ifelse(ok, p + h / 6 * (k1$d + 2 * k2$d + 2 * k3$d + k4$d), p)
    }
    t <- tube(p, g); up <- 0.5 * RHO * (q / t$A)^2 / 1000
  }
  list(p = ifelse(ok, p, NA), ke = up, choke = choke)
}

DEFAULTS <- list(bern = 1, steps = 24, ftrach = 0.5, Ku = 0.012, Kmeter = 0)

# Table of mouth flow against lung volume and alveolar pressure
flow_table <- function(L, opt = DEFAULTS, nV = 70, nP = 90, Pmax = 30) {
  Vg <- seq(L$V0 - 1.2, L$TLC, length.out = nV); Vg <- Vg[Vg > 0.3]; nV <- length(Vg)
  # Bracket the limit from below: a coarse step can jump over the singularity, so a flow above the limit can look feasible
  scan <- 40 * seq(0, 1, length.out = 61)[-1]^1.5
  fe <- matrix(!is.na(tree_exit(rep(Vg, length(scan)), rep(scan, each = nV), L, opt)$p), nV)
  first <- apply(fe, 1, function(z) which(!z)[1]); lo <- c(0, scan)[first]; hi <- scan[first]
  for (k in 1:18) { m <- (lo + hi) / 2; r <- tree_exit(Vg, m, L, opt); f <- !is.na(r$p); lo[f] <- m[f]; hi[!f] <- m[!f] }
  Qmax <- lo; jump <- max(-diff(Qmax)); if (jump > 0.05) warning(sprintf('flow limit falls with volume by %.2f L/s', jump)); ch <- tree_exit(Vg, hi, L, opt)$choke
  s <- c(0, 1 - (1 - seq(0, 1, length.out = 45)[-1])^2.2); s[length(s)] <- 1
  P <- matrix(tree_exit(rep(Vg, length(s)), as.vector(outer(Qmax, s)), L, opt)$p, nV)
  Pg <- Pmax * seq(0, 1, length.out = nP)^2
  g0 <- L$airway[1, ]
  down <- function(Q) {  # extrathoracic trachea (held open by positive pressure), larynx to mouth, and any meter
    q <- Q * 1e-3; A <- g0$Am * 1e-6 * 0.95; Re <- 2 * RHO * q / (MU * sqrt(pi * A))
    (1.5 + 0.0035 * Re) * 8 * pi * MU * q / A^2 * g0$L * 1e-3 * (1 - opt$ftrach) / 1000 + (opt$Ku + opt$Kmeter) * Q^2
  }
  Q <- matrix(0, nV, nP)
  for (i in seq_len(nV)) {
    q <- Qmax[i] * s; need <- down(q) - P[i, ] + pst(Vg[i], L)          # alveolar pressure needed for each flow
    need[1] <- 0; j <- !is.na(need); need <- cummax(need[j])
    Q[i, ] <- approx(need + seq_along(need) * 1e-9, q[j], Pg, rule = 2)$y
  }
  list(V = Vg, P = Pg, Q = Q, Qmax = Qmax, choke = ch, dV = Vg[2] - Vg[1], Pmax = Pmax, nP = nP)
}
look <- function(tb, V, P) {
  sg <- ifelse(P < 0, 0, 1)
  x <- pmin(pmax((V - tb$V[1]) / tb$dV, 0), length(tb$V) - 1.000001); i <- floor(x); fx <- x - i
  y <- pmin(sqrt(pmax(P, 0) / tb$Pmax) * (tb$nP - 1), tb$nP - 1.000001); j <- floor(y); fy <- y - j   # linear in sqrt(P)
  n <- length(tb$V); k <- i + 1 + j * n; q <- tb$Q
  sg * ((1 - fx) * ((1 - fy) * q[k] + fy * q[k + n]) + fx * ((1 - fy) * q[k + 1] + fy * q[k + 1 + n]))
}

# Rate of fall of lung volume from the force balance of the chest wall:
#   PA = Prs(V) - brake + a P0 g(V) (1 - v/vm) / (1 + v/(c vm)) - Rt v
wall_rate <- function(PA, V, a, brake, L) {
  Prs <- pst(V, L) + (V - L$Vcw) / L$Ccw
  g <- pmax((V - L$Vmin) / (L$TLC - L$Vmin), 0)
  M <- a * L$P0 * g; D <- PA - Prs + brake; vm <- L$vmax; c <- L$hill
  A <- L$Rt / (c * vm); B <- M / vm + L$Rt + D / (c * vm); C <- M - D
  v <- (-B + sqrt(pmax(B^2 + 4 * A * C, 0))) / (2 * A)
  v
}

# Simulate many starts of one lung at once. starts: data.frame(E effort, tau rise time constant, lead s, leak fraction released)
simulate <- function(L, tb, starts, compress = TRUE, tmax = 9, dt = 5e-4, keep = FALSE) {
  m <- nrow(starts); V <- rep(L$TLC, m); PA <- rep(0, m); Vm <- rep(0, m)
  B0 <- pst(L$TLC, L) + (L$TLC - L$Vcw) / L$Ccw
  act <- function(t) { x <- pmax(t - starts$lead, 0); 1 - exp(-x / starts$tau) }
  drive <- function(t) { r <- act(t); lk <- starts$leak * (starts$lead > 0) * pmin(t / 0.05, 1)
    list(a = starts$E * r, b = B0 * (1 - lk) * (1 - r)) }
  rhs <- function(t, V, PA) {
    d <- drive(t); v <- wall_rate(PA, V, d$a, d$b, L); Q <- look(tb, V, PA)
    list(dV = -v, dP = ((PB + PA) * v - PB * Q) / V, Q = Q)
  }
  solvePA <- function(t, V) { d <- drive(t); lo <- rep(0, m); hi <- rep(tb$Pmax, m)   # incompressible gas: chest and mouth flows equal
    for (k in 1:26) { mid <- (lo + hi) / 2; up <- wall_rate(mid, V, d$a, d$b, L) > look(tb, V, mid); lo <- ifelse(up, mid, lo); hi <- ifelse(up, hi, mid) }
    (lo + hi) / 2 }
  if (!compress) dt <- 2 * dt
  N <- round(tmax / dt); Qh <- matrix(0, N + 1, m); Vh <- Qh; Ph <- Qh; Gh <- Qh; Gh[1, ] <- V
  for (i in 1:N) {
    t <- (i - 1) * dt
    if (compress) {
      a <- rhs(t, V, PA); b <- rhs(t + dt / 2, V + dt / 2 * a$dV, PA + dt / 2 * a$dP)
      c <- rhs(t + dt / 2, V + dt / 2 * b$dV, PA + dt / 2 * b$dP); d <- rhs(t + dt, V + dt * c$dV, PA + dt * c$dP)
      V <- V + dt / 6 * (a$dV + 2 * b$dV + 2 * c$dV + d$dV); PA <- PA + dt / 6 * (a$dP + 2 * b$dP + 2 * c$dP + d$dP)
      Vm <- Vm + dt / 6 * (a$Q + 2 * b$Q + 2 * c$Q + d$Q)
    } else {
      q1 <- look(tb, V, solvePA(t, V)); P2 <- solvePA(t + dt / 2, V - dt / 2 * q1); q2 <- look(tb, V - dt / 2 * q1, P2)
      V <- V - dt * q2; Vm <- Vm + dt * q2; PA <- solvePA(t + dt, V)
    }
    Qh[i + 1, ] <- look(tb, V, PA); Vh[i + 1, ] <- Vm; Ph[i + 1, ] <- PA; Gh[i + 1, ] <- V
  }
  t <- (0:N) * dt
  out <- do.call(rbind, lapply(1:m, function(k) measure(t, Vh[, k], Qh[, k], Ph[, k], Gh[, k], L)))
  out <- cbind(starts, out)
  if (keep) list(m = out, t = t, V = Vh, Q = Qh, P = Ph, G = Gh) else out
}

# Spirometric measurements as in the 2019 ATS/ERS standard: time zero from the tangent at peak flow
measure <- function(t, V, Q, P, G, L) {
  end <- which(Q < 0.025 & t > t[which.max(Q)]); e <- if (length(end)) end[1] else length(t)
  w <- which(diff(sign(diff(Q))) != 0)
  k <- which.max(Q); Fp <- Q[k]; t0 <- t[k] - V[k] / Fp; at <- function(x) approx(t, V, x, rule = 2)$y
  dt <- t[2] - t[1]; h <- round(0.04 / dt); F80 <- (V[-(1:(2 * h))] - V[seq_len(length(V) - 2 * h)]) / (2 * h * dt)   # 80 ms average
  k8 <- which.max(F80); t08 <- t[k8 + h] - V[k8 + h] / F80[k8]
  up <- Q[1:k]; r <- approx(up + seq_along(up) * 1e-9, t[1:k], c(.1, .9) * Fp, ties = "ordered")$y
  first <- t[which(Q > 0.1)[1]]
  data.frame(FVC = V[e], FEV1 = at(t0 + 1), PEF = Fp, BEV = at(t0), PApeak = P[k], PAmax = max(P), Vpeak = V[k], Vg = G[k],
             comp = max((L$TLC - G) - V), comp1 = (L$TLC - approx(t, G, t0 + 1)$y) - at(t0 + 1),
             rise = 1000 * (max(t[1:k][up <= .9 * Fp]) - max(t[1:k][up <= .1 * Fp])), t0 = t0, FEV1_80 = at(t08 + 1), BEV_80 = at(t08), FEV1_first = at(first + 1))
}
narrow <- function(L, gens, area) { i <- L$airway$gen %in% gens; L$airway$Am[i] <- L$airway$Am[i] * area; L }
