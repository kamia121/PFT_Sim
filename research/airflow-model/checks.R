# Numerical checks: grid and time-step convergence, gas balance, and the incompressible limit against the exact envelope result
source("research/airflow-model/airway_model.R"); source("research/airflow-model/lungs.R"); library(parallel)
s <- rbind(data.frame(E=1,tau=c(.05,.4),lead=0,leak=0), data.frame(E=1,tau=.05,lead=.4,leak=.2))
job <- list(coarse=list(10,32,50,1e-3), study=list(14,45,70,1e-3), fine=list(40,90,140,2.5e-4))
r <- mclapply(names(job), function(k){j<-job[[k]]; do.call(rbind,lapply(c("normal","severe"),function(l){L<-LUNGS[[l]]
  tb<-flow_table(L,modifyList(OPT,list(steps=j[[1]])),nV=j[[2]],nP=j[[3]]); x<-simulate(L,tb,s,dt=j[[4]],tmax=2.6,keep=TRUE)
  bal<-max(abs((PB*L$TLC-(PB+x$P)*x$G)/PB-x$V)); y<-simulate(L,tb,s,FALSE,dt=j[[4]],tmax=2.6)
  F<-approxfun(L$TLC-tb$V,tb$Qmax,rule=2)
  th<-sapply(1:3,function(i){vp<-y$Vpeak[i]; vv<-seq(vp,L$TLC-min(tb$V)-.2,length.out=4000); tt<-cumsum(c(0,diff(vv)/F((head(vv,-1)+tail(vv,-1))/2))); approx(tt,vv,1-vp/y$PEF[i])$y})
  data.frame(run=k,lung=l,start=c("fast","slow","hesit"),FEV1=x$m$FEV1,PEF=x$m$PEF,BEV=x$m$BEV,balance=bal,FEV1_incomp=y$FEV1,envelope=th,BEVi=y$BEV)}))},mc.cores=3)
print(do.call(rbind,r),digits=4,row.names=FALSE)
