/**
 * 超导智联 · 万千星辰 — 可集成组件
 * 产品星辰围绕中心标题旋转
 * 
 * 使用：Starfield.init({ canvas, products, onClick })
 * 产品数据格式：{ id, name, subtitle, icon, color, color2, size, desc, tags }
 */

const Starfield = (() => {
  let canvas, ctx, W, H;
  let bgStars = [], productStars = [];
  let mouseX = -999, mouseY = -999;
  let products = [], onProductClick = null;

  class BgStar {
    constructor() {
      this.x = Math.random() * W;
      this.y = Math.random() * H;
      this.r = Math.random() * 1.2 + 0.2;
      this.alpha = Math.random() * 0.6 + 0.1;
      this.speed = Math.random() * 0.0003 + 0.0001;
      this.phase = Math.random() * Math.PI * 2;
    }
    draw(t) {
      const a = this.alpha * (0.5 + 0.5 * Math.sin(t * this.speed + this.phase));
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fill();
    }
  }

  class ProductStar {
    constructor(product, index, total) {
      this.product = product;
      this.index = index;
      this.orbitRadius = Math.min(W, H) * 0.32 + (index % 3) * 30;
      this.orbitSpeed = 0.00015 + (index % 3) * 0.00003;
      this.orbitOffset = (index / total) * Math.PI * 2;
      this.tilt = index % 2 === 0 ? 1 : 0.85;
      this.size = product.size * 4 + 8;
      this.glowSize = this.size * 3;
      this.x = 0; this.y = 0;
      this.hovered = false;
      this.pulsePhase = Math.random() * Math.PI * 2;
      this.orbitPausedAt = null; // 悬停时记录的角度
    }
    update(t) {
      // 先判断是否悬停
      const currentAngle = t * this.orbitSpeed + this.orbitOffset;
      const targetX = W / 2 + Math.cos(currentAngle) * this.orbitRadius;
      const targetY = H / 2 + Math.sin(currentAngle) * this.orbitRadius * this.tilt;
      const dx = mouseX - targetX, dy = mouseY - targetY;
      this.hovered = Math.sqrt(dx*dx+dy*dy) < this.size*1.5;
      
      if (this.hovered) {
        // 悬停：停在原地，记录当前角度
        if (this.orbitPausedAt === null) {
          this.orbitPausedAt = currentAngle;
        }
        return;
      }
      
      // 非悬停：正常轨道运动
      if (this.orbitPausedAt !== null) {
        // 恢复时：用暂停角度重新校准 orbitOffset，保持连续性
        this.orbitOffset = this.orbitPausedAt - t * this.orbitSpeed;
        this.orbitPausedAt = null;
      }
      
      this.x = W / 2 + Math.cos(t * this.orbitSpeed + this.orbitOffset) * this.orbitRadius;
      this.y = H / 2 + Math.sin(t * this.orbitSpeed + this.orbitOffset) * this.orbitRadius * this.tilt;
    }
    draw(t) {
      const p = this.product;
      const pulse = 1 + 0.12*Math.sin(t*0.002+this.pulsePhase);
      const s = this.size*(this.hovered?1.3:1)*pulse;
      const glowR = this.glowSize*(this.hovered?1.5:1);
      const glow = ctx.createRadialGradient(this.x,this.y,0,this.x,this.y,glowR);
      glow.addColorStop(0, p.color+'40');
      glow.addColorStop(0.4, p.color+'15');
      glow.addColorStop(1, 'transparent');
      ctx.beginPath(); ctx.arc(this.x,this.y,glowR,0,Math.PI*2); ctx.fillStyle=glow; ctx.fill();
      const core = ctx.createRadialGradient(this.x,this.y,0,this.x,this.y,s);
      core.addColorStop(0,'#fff'); core.addColorStop(0.2,p.color);
      core.addColorStop(0.7,p.color2+'cc'); core.addColorStop(1,p.color2+'00');
      ctx.beginPath(); ctx.arc(this.x,this.y,s,0,Math.PI*2); ctx.fillStyle=core; ctx.fill();
      ctx.font=`${s*0.9}px serif`; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(p.icon,this.x,this.y);
      if(this.hovered){
        ctx.font='600 14px -apple-system,PingFang SC,sans-serif'; ctx.fillStyle='#fff';
        ctx.fillText(p.name,this.x,this.y+s+20);
        ctx.font='11px -apple-system,PingFang SC,sans-serif'; ctx.fillStyle='rgba(255,255,255,0.5)';
        ctx.fillText(p.subtitle,this.x,this.y+s+38);
        ctx.beginPath(); ctx.arc(this.x,this.y,s+12,0,Math.PI*2);
        ctx.strokeStyle=p.color+'60'; ctx.lineWidth=1; ctx.stroke();
      }
    }
    contains(px,py){ const dx=px-this.x,dy=py-this.y; return Math.sqrt(dx*dx+dy*dy)<this.size*1.5; }
  }

  function drawOrbitRings(t) {
    const rs = [Math.min(W,H)*0.32, Math.min(W,H)*0.35, Math.min(W,H)*0.38];
    rs.forEach((r,i) => {
      const a = 0.04+0.02*Math.sin(t*0.0005+i);
      ctx.beginPath(); ctx.ellipse(W/2,H/2,r,r*0.85,0,0,Math.PI*2);
      ctx.strokeStyle=`rgba(255,255,255,${a})`; ctx.lineWidth=0.5; ctx.stroke();
    });
  }

  function drawCenterGlow(t) {
    const r=120*(1+0.1*Math.sin(t*0.001));
    const g=ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,r);
    g.addColorStop(0,'rgba(96,165,250,0.08)'); g.addColorStop(0.5,'rgba(167,139,250,0.04)');
    g.addColorStop(1,'transparent');
    ctx.beginPath(); ctx.arc(W/2,H/2,r,0,Math.PI*2); ctx.fillStyle=g; ctx.fill();
  }

  function animate(t) {
    ctx.clearRect(0,0,W,H);
    const bg=ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.max(W,H)*0.7);
    bg.addColorStop(0,'#0a0a1a'); bg.addColorStop(0.5,'#050510'); bg.addColorStop(1,'#000');
    ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
    bgStars.forEach(s=>s.draw(t));
    drawCenterGlow(t); drawOrbitRings(t);
    productStars.forEach(s=>{s.update(t);s.draw(t);});
    requestAnimationFrame(animate);
  }

  function resize() {
    W=canvas.width=window.innerWidth; H=canvas.height=window.innerHeight;
  }

  function init(config) {
    canvas=config.canvas||document.getElementById('starfield');
    ctx=canvas.getContext('2d');
    products=config.products||[];
    onProductClick=config.onClick||(()=>{});
    W=canvas.width=window.innerWidth; H=canvas.height=window.innerHeight;
    bgStars=Array.from({length:200},()=>new BgStar());
    productStars=products.map((p,i)=>new ProductStar(p,i,products.length));
    window.addEventListener('resize',resize);
    canvas.addEventListener('mousemove',e=>{
      mouseX=e.clientX; mouseY=e.clientY;
      canvas.style.cursor=productStars.some(s=>s.contains(e.clientX,e.clientY))?'pointer':'default';
    });
    canvas.addEventListener('click',e=>{
      for(let i=0;i<productStars.length;i++){
        if(productStars[i].contains(e.clientX,e.clientY)){onProductClick(products[i],i);break;}
      }
    });
    animate(0);
  }
  return {init};
})();
