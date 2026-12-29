# Peak flow of slow over prompt blows by FEV1/FVC, all pairs (1) and slow blows with the same FVC within 5% (2).
d <- read.csv("data/blows.csv"); d <- d[trimws(d$SPATTYPE)=="Pre"&d$ok=="True"&d$cough=="False"&d$RIDAGEYR>=18,]; d$slow <- d$bev>pmax(.1,.05*d$fvc)
r <- do.call(rbind, lapply(split(d,d$SEQN), function(p){a<-p[!p$slow,];b<-p[p$slow,]; if(nrow(a)<2||!nrow(b)) return(NULL); data.frame(r=mean(a$fev1)/mean(a$fvc),dp=100*(mean(b$pef)/mean(a$pef)-1),dv=abs(mean(b$fvc)/mean(a$fvc)-1),bl=mean(b$bev/pmax(.1,.05*b$fvc)),lead=mean(b$t0))}))
for (m in 1:2) { x <- if(m==1) r else r[r$dv<.05,]; for(k in list(c(.7,1),c(.65,.7),c(.6,.65),c(.5,.6),c(0,.5))) {y<-x[x$r>=k[1]&x$r<k[2],]; cat(m,k,"n",nrow(y),"dPEF",round(quantile(y$dp,c(.1,.5,.9))),"\n")}}
