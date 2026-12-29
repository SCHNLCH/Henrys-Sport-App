"""Fotografen am Spielfeldrand: nimmt die hockenden Menschen aus build-look.py und gibt ihnen in Blender Weste, Muetze,
Schuhe, Kamera und Hocker; Schatten in Falten und Ecken werden vorausberechnet (Cycles). Schreibt foto.json.
Aufruf: <Python mit bpy> tools/build-foto.py foto-roh.json foto.json [vorschau.png]"""
import bpy,bmesh,json,base64,numpy as np,sys,math
from mathutils import Vector,Matrix
SRC,DST=sys.argv[1:3]; SHOW=sys.argv[3] if len(sys.argv)>3 else None
d=json.load(open(SRC)); dec=lambda s,t:np.frombuffer(base64.b64decode(s),t)
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
# Farbklassen: 0 Shirt 1 Haut 2 Haar 3 Hose 4 Schwarz 5 Leuchtstreifen 6 Linse 7 Objektiv hell 8 Weste 9 Muetze
C=[(.10,.12,.16),(.6,.35,.25),(.03,.02,.01),(.03,.035,.05),(.012,.013,.016),(.75,.77,.78),(.02,.03,.09),(.62,.62,.58),(.55,.65,.03),(.03,.05,.13)]
M=[]
for i,c in enumerate(C):
    m=bpy.data.materials.new(str(i)); m.use_nodes=True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(*c,1); M.append(m)
def obj(me,cls):
    for m in M: me.materials.append(m)
    if cls is not None:
        for p in me.polygons: p.material_index=cls
    o=bpy.data.objects.new('o',me); sc.collection.objects.link(o); return o
def prim(fn,cls,T,bevel=0,smooth=True):
    b=bmesh.new(); fn(b); 
    if bevel: bmesh.ops.bevel(b,geom=b.edges[:],offset=bevel,segments=2,affect='EDGES',profile=.5)
    b.transform(T); me=bpy.data.meshes.new('p'); b.to_mesh(me); b.free()
    for p in me.polygons: p.use_smooth=smooth
    return obj(me,cls)
box=lambda x,y,z,sx,sy,sz,cls,r=.008,rot=Matrix(): prim(lambda b:bmesh.ops.create_cube(b,size=1,matrix=Matrix.Diagonal((sx,sy,sz,1))),cls,Matrix.Translation((x,y,z))@rot,r)
def ring(x,y0,y1,z,r0,r1,cls,seg=14): return prim(lambda b:bmesh.ops.create_cone(b,cap_ends=True,segments=seg,radius1=r0,radius2=r1,depth=abs(y1-y0)),cls,Matrix.Translation((x,(y0+y1)/2,z))@Matrix.Rotation(-math.pi/2,4,'X'))
def body(v):
    p=dec(v['pos'],'<i2').reshape(-1,3)/10000; ix=dec(v['idx'],'<u2').reshape(-1,3); pt=dec(v['part'],'u1'); p=p-[0,p[:,1].min(),0]
    q=np.stack([p[:,0],-p[:,2],p[:,1]],1); me=bpy.data.meshes.new('b'); me.from_pydata(q,[],ix)
    o=obj(me,None)
    for pl in me.polygons: pl.material_index=int(pt[ix[pl.index][0]]); pl.use_smooth=True
    return o,q,pt
def dress(name,v,k,fine):
    o,q,pt=body(v); out=[o]
    top=q[pt==1][:,2].max(); hz=q[(pt==2)]; cx=0; hy=(q[(q[:,2]>top-.28)&(np.abs(q[:,0])<.12)&(pt==1)])
    nah=hy[(hy[:,2]>top-.2)&(np.abs(hy[:,0])<.05)&(hy[:,1]<hz[:,1].min()+.3)]; face=nah[:,1].max(); back=hz[:,1].min(); eye=max(top,hz[:,2].max())-.125; midy=(face+back)/2
    # Weste: Rumpf ohne Aermel, nach aussen geschoben, mit zwei Leuchtstreifen
    b=bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table(); b.normal_update()
    lo,hi=q[pt==0][:,2].min(),q[pt==0][:,2].max()
    bmesh.ops.delete(b,geom=[f for f in b.faces if f.material_index!=0 or abs(f.calc_center_median().x)>.185 ],context='FACES')
    if fine:
        for h in (lo+.13,lo+.18,lo+.30,lo+.35): bmesh.ops.bisect_plane(b,geom=b.verts[:]+b.edges[:]+b.faces[:],plane_co=(0,0,h),plane_no=(0,0,1))
    b.normal_update(); mv={x:x.co+x.normal*.016 for x in b.verts}
    for x,c in mv.items(): x.co=c
    for f in b.faces:
        z=f.calc_center_median().z-lo; f.material_index=5 if fine and (.13<z<.18 or .30<z<.35) else 8; f.smooth=True
    me=bpy.data.meshes.new('w'); b.to_mesh(me); b.free(); out.append(obj(me,None))
    # Schuhe um die Fuesse
    for s in (-1,1):
        ft=q[(pt==3)&(q[:,2]<.09)&(q[:,0]*s>0)]
        if not len(ft): continue
        a,e=ft[:,1].min(),ft[:,1].max(); x=np.median(ft[:,0])
        if name=='knie' and a<-.1: out.append(box(x,a+.05,.07,.09,.10,.13,4,.02)); continue
        out+= [box(x,(a+e)/2,.05,.105,e-a+.03,.085,4,.028)]+([box(x,(a+e)/2,.012,.112,e-a+.045,.024,7,.006)] if fine else [])
    # Kamera vor dem Auge, langes Teleobjektiv
    z=eye; y=face+.03
    out+=[box(0,y,z,.15,.075,.115,4,.012 if fine else 0),box(0,y,z+.066,.07,.065,.04,4,.01 if fine else 0)]
    n=16 if fine else 7
    out+=[ring(0,y+.03,y+.12,z,.040,.044,4,n),ring(0,y+.12,y+.27,z,.046,.054,7,n),ring(0,y+.27,y+.36,z,.064,.070,4,n)]
    if fine: out+=[ring(0,y+.155,y+.185,z,.0535,.0555,4,n),ring(0,y+.22,y+.232,z,.0555,.0565,4,n),ring(0,y+.352,y+.362,z,.058,.058,6,n),ring(-.05,y-.01,y+.01,z+.07,.012,.012,7,8)]
    # Muetze verkehrt herum, damit der Schirm nicht an die Kamera stoesst
    if k==0:
        T=Matrix.Translation((0,midy+.005,eye+.035))@Matrix.Diagonal((.092,.118,.108,1))
        def dome(b):
            bmesh.ops.create_uvsphere(b,u_segments=16 if fine else 8,v_segments=10 if fine else 6,radius=1); bmesh.ops.delete(b,geom=[v for v in b.verts if v.co.z<-.02],context='VERTS')
        out+=[prim(dome,9,T),box(0,midy-.135,eye+.032,.13,.09,.012,9,.005,Matrix.Rotation(.25,4,'X'))]
        out+=[prim(lambda b:bmesh.ops.create_cone(b,cap_ends=True,segments=14 if fine else 6,radius1=.15,radius2=.16,depth=.05),4,Matrix.Translation((0,.0,q[(pt==0)][:,2].min()-.03)))]
        for s in ((-1,-1),(1,-1),(0,1)): out.append(box(s[0]*.1,s[1]*.1-.0,.22,.022,.022,.44,7,0))
    for x in bpy.context.selected_objects: x.select_set(False)
    for x in out: x.select_set(True)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.join(); o.name=name
    print(name,'fein' if fine else 'grob',len(o.data.vertices),'Punkte',sum(len(p.vertices)-2 for p in o.data.polygons),'Dreiecke'); return o
w=bpy.data.worlds.new('w'); w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); sc.world=w; w.light_settings.distance=.5
sc.render.engine='CYCLES'; sc.cycles.samples=48
g=prim(lambda b:bmesh.ops.create_grid(b,x_segments=1,y_segments=1,size=40),3,Matrix())
res={}; all_=[]
b64=lambda a,t:base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
for k,(n,v) in enumerate(d.items()):
    res[n]=[]
    for fine in (True,False):
        o=dress(n,v[0 if fine else 1],k,fine); me=o.data
        for x in all_: x.hide_render=True
        a=me.color_attributes.new('ao','FLOAT_COLOR','CORNER'); me.color_attributes.active_color=a
        for x in bpy.data.objects: x.select_set(False)
        o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.bake(type='AO',target='VERTEX_COLORS')
        me.calc_loop_triangles(); nl=len(me.loops); co=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co',co); co=co.reshape(-1,3)
        vi=np.zeros(nl,int); me.loops.foreach_get('vertex_index',vi); nr=np.zeros(nl*3); me.corner_normals.foreach_get('vector',nr); nr=nr.reshape(-1,3)
        ao=np.zeros(nl*4); a.data.foreach_get('color',ao); ao=ao.reshape(-1,4)[:,0]
        # Punkt-Mittelwert der Schatten, sonst zerfaellt das Netz in lauter Einzelecken
        mean=np.bincount(vi,ao)/np.maximum(1,np.bincount(vi)); ao=mean[vi]
        cl=np.zeros(nl,int)
        for p in me.polygons: cl[p.loop_start:p.loop_start+p.loop_total]=p.material_index
        tr=np.zeros(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('loops',tr)
        key=np.concatenate([np.round(co[vi]*5000),np.round(nr*12),cl[:,None]],1).astype(int); _,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
        P=co[vi][first]; N=nr[first]; P=np.stack([P[:,0],P[:,2],-P[:,1]],1); N=np.stack([N[:,0],N[:,2],-N[:,1]],1)
        res[n].append(dict(pos=b64(np.round(P*10000),'<i2'),nrm=b64(np.round(N*127),'i1'),part=b64(cl[first],'u1'),shade=b64(np.clip(ao[first],0,1)*255,'u1'),idx=b64(inv[tr],'<u2')))
        print('   ausgegeben',len(P),'Schatten',ao.min().round(2),np.median(ao).round(2)); all_.append(o)
json.dump(res,open(DST,'w'))
if SHOW:
    for i,o in enumerate(all_): o.hide_render=False; o.location.x=(i-1.5)*1.25
    l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN')); l.data.energy=3; l.rotation_euler=(.7,.5,.3); sc.collection.objects.link(l); w.node_tree.nodes['Background'].inputs[1].default_value=.6
    c=bpy.data.cameras.new('K'); co=bpy.data.objects.new('K',c); sc.collection.objects.link(co); sc.camera=co; c.lens=42; co.location=(-2.6,4.2,1.8); co.rotation_euler=(Vector((-.1,.15,.6))-co.location).to_track_quat('-Z','Y').to_euler()
    sc.cycles.samples=16; sc.render.resolution_x,sc.render.resolution_y=1300,620; sc.view_settings.view_transform='Standard'; sc.render.filepath=SHOW; bpy.ops.render.render(write_still=True)
