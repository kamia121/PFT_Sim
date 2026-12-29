# Checks against data not used for fitting, and the shape of the whole curve
source("research/airflow-model/airway_model.R"); source("research/airflow-model/lungs.R"); library(parallel); library(rspiro)
job <- list(normal=list("normal",0), normal_meter=list("normal",.0245), mild=list("mild",0), severe=list("severe",0), emphysema=list("emphysema",0), upper_airway_8mm=list("normal",.457), upper_airway_6mm=list("normal",1.44))
r <- mclapply(names(job), function(n){ j<-job[[n]]; L<-LUNGS[[j[[1]]]]; tb<-flow_table(L,modifyList(OPT,list(Kmeter=j[[2]],steps=12)),nV=40,nP=60)
  x<-simulate(L,tb,data.frame(E=1,tau=c(.05,.15),lead=0,leak=0),dt=1e-3,tmax=12,keep=TRUE); m<-x$m
  s<-do.call(rbind,lapply(1:2,function(i){ F<-m$FVC[i]; k<-which.max(x$Q[,i]); v<-x$V[k:nrow(x$V),i]; at<-function(p) approx(v,x$Q[k:nrow(x$Q),i],p*F,ties="ordered")$y; tv<-function(p) approx(x$V[,i],x$t,p*F,ties="ordered")$y
    c(MEF75=at(.25),MEF50=at(.5),MEF25=at(.75),FEF2575=.5*F/(tv(.75)-tv(.25))) }))
  list(tab=cbind(lung=n,m[,c("tau","FVC","FEV1","PEF","PApeak","PAmax","Vg","rise","BEV")],ratio=m$FEV1/m$FVC,s), curve=data.frame(lung=n,V=x$V[,1],Q=x$Q[,1],t=x$t))},mc.cores=4)
options(width=220); print(do.call(rbind,lapply(r,`[[`,"tab")),digits=3,row.names=FALSE); saveRDS(do.call(rbind,lapply(r,`[[`,"curve")),"research/airflow-model/out/curves.rds")
p<-function(f,...) tryCatch(f(43,1.80,1,1,...),error=function(e)NA); cat("NHANES III, man 43 y 180 cm: FEV1",p(pred_NHANES3,param="FEV1"),"FVC",p(pred_NHANES3,param="FVC"),"PEF",p(pred_NHANES3,param="PEF"),"LLN",p(LLN_NHANES3,param="PEF"),"FEF2575",p(pred_NHANES3,param="FEF2575"),"LLN",p(LLN_NHANES3,param="FEF2575"),"\n")
