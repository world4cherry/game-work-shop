"""Read only the pinned BIFF workbooks. Nothing in this tool goes to authors."""
import hashlib
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit

import xlrd


ROOT = Path(__file__).resolve().parents[1] / "art-resources"
COMMON = ("物品编号|物品名称|物品分类|细分品类|文件大小 (MB)|本地状态|官方预览|3D 展示|完整目录|"
          "主文件下载|活动关节数|可动部件与动作|游戏用途建议|文件数|格式|官方目录名|物理配置|许可协议|目录字节数")
MEASURED = ("物品编号|模型预览|物品名称|资源包|物品分类|模型大小 (MB)|三角面数|来源页面|原件下载|"
        "X 宽（米）|Y 高（米）|Z 深（米）|网格数|母模型编号及名称|许可协议|模型字节数|GLB 文件校验值（SHA-256）")


def integer(n):
    if not isinstance(n, (float, int)) or n < 0 or n != int(n):
        raise ValueError(f"Invalid count {n}")
    return int(n)


def items(src, profile):
    data = (ROOT / src["file"]).read_bytes()
    if hashlib.sha256(data).hexdigest() != src["sha256"]:
        raise ValueError("E_XLS_DIGEST " + src["id"])
    template = profile.get("template", "standard")
    if template not in {"standard", "measured"}:
        raise ValueError("E_XLS_TEMPLATE " + src["id"])
    measured = template == "measured"
    upstream = src["upstream"]
    with xlrd.open_workbook(file_contents=data, on_demand=True) as book:
        sheet = book.sheet_by_name("资源清单")
        if sheet.row_values(0) != (MEASURED if measured else COMMON).split("|") or sheet.nrows != src["count"] + 1:
            raise ValueError("E_XLS_SCHEMA " + src["id"])
        for r in range(1, sheet.nrows):
            row = sheet.row_values(r)
            if row[0] != f"{src['prefix']}-{r:04d}":
                raise ValueError("E_XLS_ID " + row[0])

            def link(col):
                url = sheet.hyperlink_map[r, col].url_or_path
                parsed = urlsplit(url)
                if parsed.scheme != "https" or parsed.netloc != urlsplit(upstream).netloc:
                    raise ValueError("E_XLS_URL " + row[0])
                return url

            base = dict(id=row[0], source=src["id"], row=r+1, name=row[2 if measured else 1],
                        category=row[4 if measured else 2], license=row[14 if measured else 17],
                        sourceUrl=link(7 if measured else 8), downloadUrl=link(8 if measured else 9),
                        sourceBytes=integer(row[15 if measured else 18]))
            if measured:
                yield dict(**base, pack=row[3], format="GLB", jointCount=None,
                           dimensionsM=row[9:12], triangles=integer(row[6]), meshes=integer(row[12]),
                           parent=None if row[13] == "整件" else row[13], modelSha256=row[16])
            else:
                if not (base["sourceUrl"].startswith(upstream + "/") and
                        base["downloadUrl"].startswith(upstream.replace("/tree/", "/resolve/") + "/")):
                    raise ValueError("E_XLS_REVISION " + row[0])
                yield dict(**base, subcategory=row[3], directory=row[15], format=row[14].replace("\n", ""),
                           files=integer(row[13]), previewUrl=link(6), viewerUrl=link(7), physicsUrl=link(16),
                           jointCount=None if row[10] == "待核实" else integer(row[10]),
                           actionHints=row[11], suggestedUse=row[12])


if __name__ == "__main__":
    if xlrd.__version__ != "2.0.2":
        raise RuntimeError("Teaching candidate requires xlrd==2.0.2")
    sources = json.loads((ROOT / "sources.json").read_bytes())
    profiles = json.loads((ROOT / "profiles.json").read_bytes())
    json.dump([row for src in sources for row in items(src, profiles.get(src["id"], {}))], sys.stdout, ensure_ascii=False, allow_nan=False)
