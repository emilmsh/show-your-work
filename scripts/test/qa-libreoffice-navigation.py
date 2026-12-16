"""Probe document navigation in the visible LibreOffice controllers."""
import json
import os
from pathlib import Path
from time import sleep

import uno
from com.sun.star.connection import NoConnectException

local = uno.getComponentContext()
resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
pipe = os.environ["QA_UNO_PIPE"]
for attempt in range(30):
    try:
        remote = resolver.resolve(f"uno:pipe,name={pipe};urp;StarOffice.ComponentContext")
        break
    except NoConnectException:
        if attempt == 29:
            raise
        sleep(1)
desktop = remote.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", remote)

def open_fixture(name):
    read_only = uno.createUnoStruct("com.sun.star.beans.PropertyValue")
    read_only.Name = "ReadOnly"
    read_only.Value = True
    path = str(Path("demo", name).resolve())
    return desktop.loadComponentFromURL(uno.systemPathToFileUrl(path), "_blank", 0, (read_only,))

writer = open_fixture("report.docx")
try:
    quote = "The sample is 40 pilot schools and 120 matched control schools."
    search = writer.createSearchDescriptor()
    search.SearchString = quote
    hit = writer.findFirst(search)
    assert hit is not None
    assert writer.CurrentController.select(hit)
    assert writer.CurrentController.getSelection().getByIndex(0).getString() == quote
    print(json.dumps({"writer": "pass", "selection": quote}))
finally:
    writer.close(True)

calc = open_fixture("model.xlsx")
try:
    sheet = calc.Sheets.getByName("Assumptions")
    cell = sheet.getCellRangeByName("B3")
    assert cell.getCellByPosition(0,0).Value == 4800
    calc.CurrentController.setActiveSheet(sheet)
    assert calc.CurrentController.select(cell)
    address = calc.CurrentController.getSelection().getRangeAddress()
    assert (address.StartColumn,address.StartRow,address.EndColumn,address.EndRow) == (1,2,1,2)
    assert calc.CurrentController.getActiveSheet().Name == "Assumptions"
    print(json.dumps({"calc": "pass", "selection": "Assumptions!B3"}))
finally:
    calc.close(True)

impress = open_fixture("slides.pptx")
try:
    slide = impress.getDrawPages().getByIndex(2)
    impress.CurrentController.setCurrentPage(slide)
    assert impress.CurrentController.getCurrentPage().getName() == slide.getName()
    print(json.dumps({"impress": "pass", "slide": 3}))
finally:
    impress.close(True)
