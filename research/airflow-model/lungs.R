# Lungs used in the study. Normal is fitted to one data set (men in Pedersen 1997); the obstructed lungs are set by FEV1/FVC alone.
base <- list(airway = AIRWAY, V0 = 2.2, CE = 2.8, Vtr = 5.0, Vm = 7.9, TLC = 7.5, RVref = 1.9, Vcw = 5.2, Ccw = 2.2, Vmin = 1.5,
             P0 = 22, vmax = 35, hill = .4, Rt = .1)
OPT <- modifyList(DEFAULTS, list(Ku = 0.035, steps = 14))
normal <- narrow(narrow(base, 0:4, 1.9), 5:23, 1.13)
mild <- narrow(normal, 4:23, .62); mild$Vmin <- 1.9; mild$RVref <- 2.4
severe <- narrow(normal, 4:23, .40); severe$Vmin <- 2.9; severe$RVref <- 3.6; severe$TLC <- 7.8; severe$Vm <- 8.2; severe$V0 <- 2.5; severe$Vtr <- 5.3; severe$Vcw <- 5.6
emphysema <- modifyList(narrow(normal, 4:23, .60), list(TLC = 8.6, Vm = 9.3, V0 = 3.2, CE = 4.6, Vtr = 6.8, Vmin = 3.9, RVref = 4.4, Vcw = 6.6))
LUNGS <- list(normal = normal, mild = mild, severe = severe, emphysema = emphysema)
