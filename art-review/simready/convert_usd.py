"""Convert audited NVIDIA USD geometry to embedded, metre-scale glTF 2.0.

No mesh, animation, proxy or texture is invented here. Inputs come from the
pinned upstream package, not from previous exported scenes. This authoring
utility is deliberately separate from the offline player and the author kit.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import re
import struct

import numpy as np
from PIL import Image
from pxr import Gf, Usd, UsdGeom, UsdPhysics, UsdShade

REV = 'c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
ROOT = 'https://huggingface.co/datasets/nvidia/simready-assets/'
TERMS = '9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411'
# Row vectors, X right, Z up -> X right, Y up. A pure rotation preserves winding.
Y_UP = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], dtype=np.float64)


def check(ok, field):
    if not ok:
        raise ValueError(field)


def digest(data):
    return sha256(data).hexdigest()


def encoded(o):
    return json.dumps(o, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()


def load(file):
    return json.loads(file.read_bytes())


def verify_source(source):
    """Check license, manifest, root, and hashes before composing trusted local USD."""
    name = source.name
    check(re.fullmatch(r'[a-zA-Z0-9_]+', name), name)
    package = source / 'com.nvidia.simready.packaging.json'
    bom = source / '.metadata/com.nvidia.simready.packaging.bom.json'
    header = load(package)
    check(header['license'] == 'CC-BY-4.0' and
          header['package_id'].startswith('simready.hf.nvidia.simready-assets.' + name + '.'), name)
    check(digest((source / '.metadata/LICENSE.txt').read_bytes()) == TERMS, 'License mismatch')
    entry = next(r for r in header['metadata'] if r['name'] == bom.name)
    check(digest(bom.read_bytes()) == entry['hash']['sha256'], 'BOM mismatch')
    files = []
    indexed = set()
    for item in load(bom)['items']:
        key = item['relative_path']
        if '.thumbs/' in key or not key.startswith('simready_usd/'):
            continue
        f = source / key
        check(f.resolve().is_relative_to(source.resolve()) and not f.is_symlink(), key)
        data = f.read_bytes()
        check(key not in indexed and digest(data) == item['hash']['sha256'] and len(data) == item['size'], key)
        indexed.add(key)
    for f in sorted(source.rglob('*')):
        if not f.is_file():
            continue
        key = f.relative_to(source).as_posix()
        if key not in indexed and key not in ('.metadata/LICENSE.txt', '.metadata/com.nvidia.simready.packaging.bom.json', package.name):
            if key.startswith('simready_usd/') and '.thumbs/' not in key:
                raise ValueError('Unlisted input ' + key)
            continue
        data = f.read_bytes()
        files.append(dict(path=key, sha256=digest(data), bytes=len(data)))
    roots = [k for k in indexed if re.fullmatch(r'simready_usd/sm_' + name + r'_01\.usda?', k)]
    check(len(roots) == 1, f'Root {name}: {roots}')
    return header, files, roots[0]


def padded(b, c=b'\0'):
    return b + c * (-len(b) % 4)


def shader_input(prim, name, fallback):
    attr = prim.GetAttribute('inputs:' + name)
    value = attr.Get() if attr else None
    return fallback if value is None else value


def texture_source(prim, name):
    attr = prim.GetAttribute('inputs:' + name)
    sources = attr.GetConnections() if attr else []
    if not sources:
        return None
    return prim.GetStage().GetPrimAtPath(sources[0].GetPrimPath())


def uv_info(texture):
    if not texture:
        return 'st', np.ones(2), np.zeros(2), 0.
    src = texture_source(texture, 'st')
    scale, offset, rotation = np.ones(2), np.zeros(2), 0.
    if src and src.GetAttribute('info:id').Get() == 'UsdTransform2d':
        scale = np.asarray(shader_input(src, 'scale', scale))
        offset = np.asarray(shader_input(src, 'translation', offset))
        rotation = math.radians(shader_input(src, 'rotation', 0))
        src = texture_source(src, 'in')
    name = str(shader_input(src, 'varname', 'st')) if src else 'st'
    return name, scale, offset, rotation


class EmbeddedGLB:
    def __init__(self, source, cap):
        self.source, self.cap = source, cap
        self.raw = bytearray()
        self.maps, self.materials, self.nodes = {}, {}, []
        self.doc = dict(asset=dict(version='2.0', generator='Workshop USD importer 2',
                                   copyright='NVIDIA · ' + source.name + ' · CC BY 4.0'),
                        scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[],
                        textures=[], images=[], bufferViews=[], accessors=[])
        self.triangles = 0
        self.low, self.high = np.full(3, np.inf), np.full(3, -np.inf)

    def push(self, key, item):
        items = self.doc[key]
        items.append(item)
        return len(items) - 1

    def view(self, data):
        index = self.push('bufferViews', dict(buffer=0, byteOffset=len(self.raw), byteLength=len(data)))
        self.raw.extend(padded(data))
        return index

    def accessor(self, array, kind, bounds=False):
        check(np.isfinite(array).all() and len(array), 'invalid ' + kind)
        array = np.ascontiguousarray(array, dtype='<u4' if kind == 'SCALAR' else '<f4')
        desc = dict(bufferView=self.view(array.tobytes()), componentType=5125 if kind == 'SCALAR' else 5126,
                    count=len(array), type=kind)
        if bounds:
            desc.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
        return self.push('accessors', desc)

    def texture(self, texture, role):
        asset = shader_input(texture, 'file', None)
        check(asset and asset.resolvedPath, 'Missing texture for ' + str(texture.GetPath()))
        f = Path(asset.resolvedPath).resolve()
        check(f.is_relative_to((self.source / 'simready_usd').resolve()), f)
        if f not in self.maps:
            image = Image.open(f)
            edge = self.cap if role == 'color' else min(512, self.cap)
            image.thumbnail((edge, edge), Image.Resampling.LANCZOS)
            buf = BytesIO()
            alpha = 'A' in image.getbands() and image.getchannel('A').getextrema()[0] < 255
            if role == 'color' and alpha:
                image.convert('RGBA').save(buf, 'PNG')
                mime = 'image/png'
            else:
                image.convert('RGB').save(buf, 'JPEG', quality=93, subsampling=0)
                mime = 'image/jpeg'
            pic = self.push('images', dict(bufferView=self.view(buf.getvalue()), mimeType=mime))
            self.maps[f] = self.push('textures', dict(source=pic))
        return dict(index=self.maps[f])

    def material(self, material):
        check(material and material.GetPrim().IsValid(), 'Missing USD material')
        surf = next((p for p in material.GetPrim().GetFilteredChildren(Usd.TraverseInstanceProxies())
                     if p.GetAttribute('info:id').Get() == 'UsdPreviewSurface'), None)
        check(surf, 'No USD preview surface for ' + str(material.GetPath()))
        albedo = texture_source(surf, 'diffuseColor')
        orm = texture_source(surf, 'roughness')
        normal = texture_source(surf, 'normal')
        rgb = [1, 1, 1] if albedo else list(shader_input(surf, 'diffuseColor', [.18]*3))
        opacity = float(shader_input(surf, 'opacity', 1))
        metal = 1 if texture_source(surf, 'metallic') else float(shader_input(surf, 'metallic', 0))
        rough = 1 if orm else float(shader_input(surf, 'roughness', .5))
        pbr = dict(baseColorFactor=np.clip([*rgb, opacity], 0, 1).tolist(),
                   metallicFactor=metal, roughnessFactor=rough)
        mat = dict(name=material.GetPrim().GetName(), pbrMetallicRoughness=pbr, doubleSided=True)
        if albedo:
            pbr['baseColorTexture'] = self.texture(albedo, 'color')
        if orm:
            pbr['metallicRoughnessTexture'] = self.texture(orm, 'orm')
        if normal:
            mat['normalTexture'] = self.texture(normal, 'normal')
        if opacity < 1 or texture_source(surf, 'opacity'):
            mat['alphaMode'] = 'BLEND'
        token = encoded(mat)
        if token not in self.materials:
            self.materials[token] = self.push('materials', mat)
        return self.materials[token], uv_info(albedo or orm or normal)

    def chunk(self, name, vertices, mat, triangles):
        # Weld only identical position, normal and UV tuples. Never weld UV seams.
        values, inverse = np.unique(np.ascontiguousarray(vertices, dtype='<f4'), axis=0, return_inverse=True)
        attrs = dict(POSITION=self.accessor(values[:, :3], 'VEC3', True),
                     NORMAL=self.accessor(values[:, 3:6], 'VEC3'),
                     TEXCOORD_0=self.accessor(values[:, 6:8], 'VEC2'))
        index = self.accessor(inverse.ravel(), 'SCALAR')
        check(len(vertices) == 3 * triangles, name)
        self.triangles += triangles
        return dict(attributes=attrs, indices=index, material=mat)

    def mesh(self, prim, pivot, translation):
        mesh = UsdGeom.Mesh(prim)
        m = np.asarray(UsdGeom.Xformable(prim).ComputeLocalToWorldTransform(0))
        rotation = m[:3, :3] @ Y_UP
        points = np.asarray(mesh.GetPointsAttr().Get()) @ rotation + m[3, :3] @ Y_UP
        # Catalog dimensions follow the raw q=0 GLB, as does the renderer when
        # placing it. A control applies its (possibly nonzero) USD rest later.
        points = points - pivot
        bare = points.astype('<f4').astype(np.float64) + translation
        self.low = np.minimum(self.low, bare.min(axis=0))
        self.high = np.maximum(self.high, bare.max(axis=0))
        counts = np.asarray(mesh.GetFaceVertexCountsAttr().Get())
        indices = np.asarray(mesh.GetFaceVertexIndicesAttr().Get())
        check(counts.min() >= 3 and counts.sum() == len(indices), prim.GetPath())
        # Independently expand face-varying normals/UVs before triangulation.
        def corners(a, interpolation):
            if interpolation in ('vertex', 'varying'):
                return a[indices]
            if interpolation == 'uniform':
                return np.repeat(a, counts, axis=0)
            if interpolation == 'constant':
                return np.repeat(a, len(indices), axis=0)
            check(interpolation == 'faceVarying' and len(a) == len(indices), prim.GetPath())
            return a
        positions = points[indices]
        normal = mesh.GetNormalsAttr().Get()
        check(normal is not None, 'Missing normals ' + str(prim.GetPath()))
        normals = corners(np.asarray(normal), mesh.GetNormalsInterpolation()) @ np.linalg.inv(rotation).T
        mag = np.linalg.norm(normals, axis=1, keepdims=True)
        check((mag > 1e-9).all(), 'Zero normals')
        normals /= mag
        groups = []
        unbound = np.ones(len(counts), dtype=bool)
        for group in prim.GetFilteredChildren(Usd.TraverseInstanceProxies()):
            if group.IsA(UsdGeom.Subset):
                faces = np.asarray(group.GetAttribute('indices').Get(), dtype=int)
                if not len(faces):
                    continue
                check(unbound[faces].all(), 'Overlapping face sets ' + str(group.GetPath()))
                unbound[faces] = False
                groups.append((group, faces))
        if unbound.any():
            groups.append((prim, np.flatnonzero(unbound)))
        starts = np.cumsum(counts) - counts
        flip = (mesh.GetOrientationAttr().Get() == 'leftHanded') != (np.linalg.det(rotation) < 0)
        for group, faces in groups:
            mat = UsdShade.MaterialBindingAPI(group).ComputeBoundMaterial()[0]
            material, (var, scale, offset, angle) = self.material(mat)
            uv = UsdGeom.PrimvarsAPI(prim).GetPrimvar(var)
            check(uv and uv.HasValue(), 'Missing UV set ' + var + ' ' + str(prim.GetPath()))
            coords = corners(np.asarray(uv.ComputeFlattened()), uv.GetInterpolation())
            c, s = math.cos(angle), math.sin(angle)
            uv = (coords * scale) @ np.array([[c, s], [-s, c]]) + offset
            uv[:, 1] = 1 - uv[:, 1]
            fans = []
            for k in range(1, counts[faces].max()-1):
                origin = starts[faces[counts[faces] >= k+2]]
                fans.append(np.column_stack((origin, origin+k, origin+k+1)))
            tri = np.vstack(fans)
            ix = (tri[:, ::-1] if flip else tri).ravel()
            yield self.chunk(prim.GetName(), np.column_stack((positions[ix], normals[ix], uv[ix])), material, len(tri))

    def convert(self, stage):
        check(UsdGeom.GetStageMetersPerUnit(stage) == 1 and UsdGeom.GetStageUpAxis(stage) == 'Z', 'Expected metres and Z up')
        def body(path):
            fields = str(path).split('/')
            check(len(fields) >= 4 and fields[1:3] == ['RootNode', 'Geometry'], path)
            return '/'.join(fields[:4])
        groups, joints = defaultdict(list), {}
        for p in stage.Traverse(Usd.TraverseInstanceProxies()):
            if p.IsA(UsdGeom.Mesh):
                image = UsdGeom.Imageable(p)
                if image.ComputePurpose() in ('default', 'render') and image.ComputeVisibility() != 'invisible':
                    groups[body(p.GetPath())].append(p)
            if p.IsA(UsdPhysics.Joint):
                j = UsdPhysics.Joint(p)
                a, b = j.GetBody0Rel().GetTargets(), j.GetBody1Rel().GetTargets()
                if len(a) == len(b) == 1:
                    check(body(b[0]) not in joints, 'Multiple parents ' + str(b))
                    joints[body(b[0])] = (p, body(a[0]))
        check(groups, 'No renderable meshes')
        for path, meshes in groups.items():
            name = path.rsplit('/', 1)[-1]
            index = len(self.nodes)
            node = dict(node='/nodes/' + str(index), name=name, usdBody=path)
            pivot = np.zeros(3)
            if path in joints:
                p, parent = joints[path]
                node.update(joint=str(p.GetPath()), parent=parent)
                check(parent in groups, parent)
                if not p.IsA(UsdPhysics.FixedJoint):
                    def attr(key):
                        return p.GetAttribute('physics:' + key).Get()
                    check(p.IsA(UsdPhysics.PrismaticJoint) or p.IsA(UsdPhysics.RevoluteJoint), p.GetPath())
                    check(np.linalg.norm(np.asarray(attr('localPos1'))) < 1e-5, 'Unreviewed pivot')
                    matrix = UsdGeom.Xformable(stage.GetPrimAtPath(path)).ComputeLocalToWorldTransform(0)
                    pivot = np.array(matrix.Transform(Gf.Vec3d(attr('localPos1')))) @ Y_UP
                    joint_space = Gf.Rotation(Gf.Quatd(attr('localRot1')))
                    local = Gf.Vec3d(*np.eye(3)['XYZ'.index(attr('axis'))].tolist())
                    axis = np.array(matrix.TransformDir(joint_space.TransformDir(local))) @ Y_UP
                    axis /= np.linalg.norm(axis)
                    low, high = float(attr('lowerLimit')), float(attr('upperLimit'))
                    if not math.isfinite(low+high):
                        check((low, high) == (-math.inf, math.inf), 'Unbounded joint')
                        limits, rest = 'unbounded', 0
                    else:
                        check(low < high, 'Empty joint range')
                        limits, rest = [low, high], min(max(0, low), high)
                    # glTF stores q=0. Engine applies the signed rest exactly once.
                    node.update(kind='prismatic' if p.IsA(UsdPhysics.PrismaticJoint) else 'revolute',
                                axis=np.round(axis, 12).tolist(), limits=limits, rest=rest)
            translation = pivot
            if node.get('kind') == 'prismatic':
                translation = pivot - np.asarray(node['axis'])*node['rest']
            primitives = [part for m in meshes for part in self.mesh(m, pivot, translation)]
            node['translation'] = translation.tolist()
            self.nodes.append(node)
            self.doc['scenes'][0]['nodes'].append(index)
            self.doc['nodes'].append(dict(name=name, mesh=index, translation=node['translation']))
            self.doc['meshes'].append(dict(name=name, primitives=primitives))
        self.doc['buffers'] = [dict(byteLength=len(self.raw))]
        for key in ['images', 'textures']:
            if not self.doc[key]:
                del self.doc[key]
        text = padded(encoded(self.doc), b' ')
        return (struct.pack('<4s4I', b'glTF', 2, 28+len(text)+len(self.raw), len(text), 0x4e4f534a)
                + text + struct.pack('<2I', len(self.raw), 0x004e4942) + self.raw)


def convert(source, dest, spec):
    name = source.name
    header, files, usd = verify_source(source)
    stage = Usd.Stage.Open(str(source/usd))
    check(stage and str(stage.GetDefaultPrim().GetPath()) == '/RootNode', usd)
    imported = EmbeddedGLB(source, spec.get('textureSize', 1024))
    data = imported.convert(stage)
    check(len(data) <= 12000000, 'GLB exceeds author budget ' + name)
    tags = list(dict.fromkeys([*spec['tags'], name, 'simready', 'nvidia']))
    root_file = next(f for f in files if f['path'] == usd)
    asset = dict(id='nvidia-simready/' + name.replace('_', '-').lower() + '@1',
                 pack='nvidia-simready', version=1, style='realistic', author='NVIDIA', license='CC-BY-4.0',
                 source=ROOT+'tree/'+REV+'/'+name, proof='simready.json',
                 original=ROOT+'resolve/'+REV+'/'+name+'/'+usd, inputHash=root_file['sha256'],
                 sha256=digest(data), bytes=len(data), triangles=imported.triangles,
                 size=(imported.high-imported.low).round(9).tolist(), center=((imported.high+imported.low)/2).round(9).tolist(),
                 units='gltf metres; verify physical scale', tags=tags, roles=['prop', 'decoration'],
                 suggestedCollider=spec.get('collider', 'box'),
                 conversion='USD to GLB · Z-up to Y-up · rigid pivots · embedded PBR textures')
    proof = dict(**asset, slug=name, revision=REV, notice='© NVIDIA · '+name+' · CC BY 4.0',
                 changes='从原 USD 导出可见三角网格，转为米制 Y 向上，按原关节重定位节点，转换预览材质并压缩贴图。排除仿真代理和缩略图。',
                 packageId=header['package_id'], packageHash=header['package_hash']['sha256'], files=files,
                 converter=dict(version=2, sourceUp='Z', targetUp='Y', metersPerUnit=1, angleUnit='deg',
                                textureSize=imported.cap, nodes=imported.nodes))
    out = dest / name
    out.mkdir()
    (out/'model.glb').write_bytes(data)
    for k, value in [('asset', asset), ('proof', proof)]:
        (out/(k+'.json')).write_bytes(encoded(value)+b'\n')
    print(name, 'triangles', imported.triangles, 'bytes', len(data), 'nodes', len(imported.nodes), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--select', nargs='+')
    args = parser.parse_args()
    specs = load(Path(__file__).with_name('selection.json'))
    # Additional whole objects are opt-in. Default reproduction of the original
    # calibrated selection must retain its exact scope.
    if args.select:
        extra = load(Path(__file__).parents[1] / 'author/selection.json')['simready']
        check(not (specs.keys() & extra.keys()), 'Duplicate SimReady selection')
        specs.update(extra)
    args.destination.mkdir(parents=True, exist_ok=False)
    for slug in args.select or specs:
        convert(args.source/slug, args.destination, specs[slug])
