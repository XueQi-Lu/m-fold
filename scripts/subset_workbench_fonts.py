"""Rebuild the offline workbench font subsets from upstream variable TrueType files.

Run with fonttools and brotli installed:
  python scripts/subset_workbench_fonts.py Manrope[wght].ttf NotoSansSC[wght].ttf
The original SIL OFL notices are shipped in frontend/public/type.
"""
import argparse
from pathlib import Path

from fontTools import subset

ASSETS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "assets"
LATIN = "".join(map(chr, range(0x20, 0x7F))) + "\u00a0·–—−"
CHINESE = (
    "章节折页栖月的书房魔法学者账号工作台窗口与性能额度中心项目空间社区代理池通知设置"
    "全部同步检查停止完成关掉打开添加删除保存新建操作确认取消重试批量管理隐私概览收起托盘"
    "浅深色自动跟随系统本地局搜索线路连接外部浏览登录运行休眠退出关闭当前查询状态仍在检索"
    "警告错误失败在线需要留意可分配独立订阅源已绑定未检测最近文件常用视图关注默认排序资料"
    "信息上次周剩余使用运行正常历史余额暂无帐号筛选卡片列表详情内容导出备份立即查看更新"
    "帮助效果显示系统主题等会选择数据安全浏览器网络通用总览请选择加载更多暂添加排序刷新"
    "读个人空间素材进度桌面复制读取回复目标未找到仍需要登录中需关注容新版筛选后恢复排列"
    "调整禁用缓存新旧接口地址帮助项目协作栏浅暗锚深可输入保持不变、。？：；“”（）！【】"
)

def build(source: Path, output: str, family: str, characters: str):
    options = subset.Options()
    options.flavor = "woff2"
    options.name_IDs = ["*"]
    font = subset.load_font(str(source), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=characters)
    subsetter.subset(font)
    # Distinguish the modified, partial font from either upstream full font.
    name = font["name"]
    for identifier, value in {
        1: family, 3: f"{family}: UI subset", 4: family, 6: family.replace(" ", ""),
        16: family, 21: family, 25: family.replace(" ", ""),
    }.items():
        name.removeNames(nameID=identifier)
        name.setName(value, identifier, 3, 1, 0x409)
    subset.save_font(font, str(ASSETS / output), options)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manrope", type=Path)
    parser.add_argument("noto_sans_sc", type=Path)
    args = parser.parse_args()
    build(args.manrope, "manrope-latin.woff2", "MFold Latin", LATIN)
    build(args.noto_sans_sc, "noto-sans-sc-ui.woff2", "MFold Chinese", CHINESE)
