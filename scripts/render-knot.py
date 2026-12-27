"""Render the original archive knot offline with NumPy and Pillow."""
from pathlib import Path
import numpy as np
from PIL import Image

size = 2400
depth = np.full((size, size), -10., dtype=np.float32)
# Each cross-section is a rounded cobalt record with a narrow polished bevel.
for t in np.linspace(0, 2*np.pi, 252, endpoint=False):
    x = np.sin(t) + 2*np.sin(2*t)
    y = np.cos(t) - 2*np.cos(2*t)
    z = -1.35*np.sin(3*t)
    a = .39
    x, y = x*np.cos(a)-y*np.sin(a), x*np.sin(a)+y*np.cos(a)
    y, z = y*.96-z*.28, z*.96+y*.28
    r = .82 + .14*np.cos(3*t+.8)
    scale = size/8.7
    u, v = int(size*.5+scale*x), int(size*.47-scale*y)
    h = int(scale*r)+1
    Y,X = np.ogrid[-h:h+1,-h:h+1]
    D = (X/scale)**2+(Y/scale)**2
    patch = depth[v-h:v+h+1,u-h:u+h+1]
    np.maximum(patch, np.where(D<r*r, z+np.sqrt(np.maximum(0,r*r-D)), -10),out=patch)

dy,dx = np.gradient(depth,1/scale)
nz = 1/np.sqrt(1+dx*dx+dy*dy)
nx,ny = -dx*nz,-dy*nz
# Softbox reflections, sky fill and occlusion under overlapping strands.
light = np.maximum(0,-.4*nx-.76*ny+.51*nz)
spec = np.exp(-((ny+.56+.15*nx)/.18)**2)*.72 + .4*np.exp(-((nx-.8)/.12)**2)
shade = np.clip(.75+depth*.21,.21,1)
for shift in (24,72,150):
    shade *= np.where(np.roll(depth,(shift,shift//2),(0,1))>depth+shift/scale*1.6,.73,1.)
blue = np.stack([7+25*light,12+55*light,105+145*light],axis=-1)
rgb = (blue+spec[:,:,None]*np.array([74,106,140]))*shade[:,:,None]
rgba = np.dstack((rgb,255*(depth>-9))).clip(0,255).astype('uint8')
im = Image.fromarray(rgba)
im = im.crop(im.getbbox())
im.thumbnail((1640,1640), Image.Resampling.LANCZOS)
im.save(Path(__file__).resolve().parent/'legacy-artwork/archive-knot.webp',quality=94)
