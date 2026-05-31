

let STOCK_MAP = {};

async function loadStockList() {
  try {
    const res = await fetch(
      "https://ezir.fpts.com.vn/ThongTinDoanhNghiep/ThongTinCompanyViEn?culture=vi-VN&{}",
      {
        method: "GET",
      }
    );
    const data = await res.json();

    STOCK_MAP = data.reduce((acc, item) => {
      acc[item.astock_CODE.toUpperCase()] = item.acpnyid;
      return acc;
    }, {});
  } catch (err) {
    console.error("Load stock list failed", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadStockList();

  const input = document.getElementById("stockId");
  if (input) {
    input.focus();
    input.select();
  }
});

function parseNumber(str) {
  if (!str || str.trim() === "-") return null;
  if (str.includes("%")) return str;

  let isNegative = str.includes("(");
  let num = str.replace(/[(),\s]/g, "").replace(/&nbsp;/g, "");
  num = Number(num);

  return isNegative ? -num : num;
}

function getYears(doc) {
  const headers = doc.querySelectorAll("#t0 td.reportTitle span");
  return Array.from(headers).map((el) => el.textContent.trim());
}

function roundTo3(num) {
  return Math.round(num * 1000) / 1000;
}

function addDot(str) {
  return str.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function formatNumberForExcel(value) {
  if (value === null || value === undefined || value === "") return "";
  
  const str = String(value);
  
  // Replace dots with commas for Excel Vietnamese format
  // This converts both decimal separators and percentages
  // Example: 1.23 -> 1,23 and 1.23% -> 1,23%
  return str.replace(/\./g, ",");
}

function getRowDataFuzzy(doc, keywords) {
  const rows = Array.from(doc.querySelectorAll('[id^="t"]'))
    .filter(el => /^t\d+$/.test(el.id));
  if (rows?.length < 2) return null;

  for (let table of rows) {
    const text = table.querySelector("table tbody tr td")?.innerText;
    if (text && keywords.some(keyword => text.trim().toUpperCase() === keyword.toUpperCase())) {
      const cells = Array.from(table.querySelectorAll("tbody > tr > td"));
      cells.shift();
      return Array.from(cells).map((el) => parseNumber(el.innerText));
    }
  }
  return [];
}

function extractData(doc, isBank) {
  const years = getYears(doc);
  const result = {};

  const netInterestIncome = getRowDataFuzzy(doc, ["Thu nhập lãi thuần"]);
  const totalAssets = getRowDataFuzzy(doc, ["Tổng tài sản"]);
  console.log("totalAssets: ", totalAssets);
  const equity = getRowDataFuzzy(doc, ["Nguồn vốn chủ sở hữu"]);
  const netProfit = getRowDataFuzzy(doc, ["Lợi nhuận sau thuế"]);
  const eps = getRowDataFuzzy(doc, ["EPS cơ bản"]);
  const bvps = getRowDataFuzzy(doc, ["Giá trị sổ sách (BVPS)"]);

  const pe_year = getRowDataFuzzy(doc, ["P/E cuối kì", "P/B cuối kỳ"]);
  const pb_year = getRowDataFuzzy(doc, ["P/B cuối kì", "P/B cuối kỳ"]);
  const cir = getRowDataFuzzy(doc, ["Chi phí hoạt động/ Tổng thu nhập"]);
  const roa = getRowDataFuzzy(doc, ["ROA"]);
  const roe = getRowDataFuzzy(doc, ["ROE"]);
  const roic = getRowDataFuzzy(doc, ["Tỉ suất lợi nhuận gộp/Doanh thu"]);
  const nim = getRowDataFuzzy(doc, ["Thu nhập lãi cận biên (NIM)"]);
  const npl = getRowDataFuzzy(doc, ["Tỷ lệ nợ xấu"]);
  const llr = getRowDataFuzzy(doc, ["Tỷ lệ bao phủ nợ xấu (LLCR)"]);

  years.forEach((year, i) => {
    result[year] = {
      TotalAssets: totalAssets[i],
      averageTotalAsset: totalAssets[i + 1]
        ? (totalAssets[i] + totalAssets[i + 1]) / 2
        : totalAssets[i],
      Equity: equity[i],
      NetProfit: netProfit[i],
      EPS: eps[i],
      BVPS: bvps[i],
      PE_year: pe_year[i],
      PB_year: pb_year[i],
      ROA: roa[i],
      ROE: roe[i],
      ROIC: roic[i],
    };
    if (isBank) {
      result[year].NII = netInterestIncome[i];
      result[year].CIR = cir[i];
      result[year].NPL = npl[i];
      result[year].LLR = llr[i];
      result[year].NIM = nim[i];
    }
  });
  
  return result;
}

function calculateMetrics(data, isBank) {
  const result = {};

  for (let year in data) {
    const d = data[year];
    result[year] = {
      TotalAssets: d.TotalAssets,
      Equity: d.Equity,
      NetProfit: d.NetProfit,
      EPS: d.EPS,
      BVPS: d.BVPS,
      PE_year: d.PE_year,
      PB_year: d.PB_year,
      ROA: d.ROA,
      ROE: d.ROE,
    };

    if (isBank) {
      result[year].NII = d.NII;
      result[year].CIR = d.CIR;
      result[year].NPL = d.NPL;
      result[year].LLR = d.LLR;
      result[year].NIM = d.NIM;

      const nim = Number(d.NIM?.split("%")[0]);
      if (d.averageTotalAsset && nim > 6) {
        result[year].NIM = `${Number(d.NII) / Number(d.averageTotalAsset)}%`;
      }
    }
  }

  return result;
}

function runWithHTML(html, isBank) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const rawData = extractData(doc, isBank);
  const finalData = calculateMetrics(rawData, isBank);

  return finalData;
}

async function getHTML(
  stockId,
  fy = "2025",
  cn = "6",
  pd = "0",
  dt = "1",
  un = "1"
) {
  const url = `https://ezsearch.fpts.com.vn/Services/EzData/ProcessLoadRuntime.aspx?s=${stockId}&cGroup=Finance&cPath=Services/EzData/FinanceReport&ReportID=Rat&pd=${pd}&dt=${dt}&fy=${fy}&cn=${cn}&un=${un}`;

  try {
    const res = await fetch(url, { method: "POST" });
    return await res.text();
  } catch (err) {
    console.error(err);
    return null;
  }
}

// ===== render =====
function renderTable(data, container) {
  const years = Object.keys(data);
  const reverseYears = [];
  for(const y of years) {
    reverseYears.unshift(y);
  }

  reverseYears.pop();
  if (!reverseYears.length) {
    container.innerHTML = "Không có dữ liệu";
    return;
  }

  const metrics = Object.keys(data[reverseYears[0]]);
  let html = `<div class="table-wrapper"><table><thead><tr><th>Metric</th>`;

  // header = years
  reverseYears.forEach((y) => {
    html += `<th>${y}</th>`;
  });

  html += `</tr></thead><tbody>`;

  // rows = metrics
  metrics.forEach((m) => {
    html += `<tr><td>${m}</td>`;

    reverseYears.forEach((y) => {
      let value = data[y][m];
      if(value && typeof value === "string" && (value.includes("NaN") || value.includes("-"))) value = "";
      html += `<td>${formatNumberForExcel(value ?? "")}</td>`;
    });

    html += `</tr>`;
  });

  html += `</tbody></table></div>`;

  container.innerHTML = html;

  // show copy button
  document.getElementById("copyBtn").classList.remove("hidden");
}

// ===== UI =====
document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const errorDiv = document.getElementById("error");
  let stockId = document.getElementById("stockId").value;
  const loading = document.getElementById("loading");
  stockId = STOCK_MAP[stockId?.toUpperCase()];
  if (!stockId) {
    errorDiv.innerHTML = "⚠️ Mã cổ phiếu không hợp lệ";
    errorDiv.classList.remove("hidden");
    loading.classList.add("hidden");
    return;
  }


  const year = document.getElementById("year").value;
  const count = document.getElementById("count").value;
  const isBank = document.getElementById("isBank").checked;
  const resultDiv = document.getElementById("result");

  // reset UI
  loading.classList.remove("hidden");
  resultDiv.innerHTML = "";
  errorDiv.classList.add("hidden");
  errorDiv.innerHTML = "";

  try {
    const html = await getHTML(stockId, year, count);

    // ===== CASE 1: API FAIL =====
    if (!html || html.length < 50) {
      throw new Error("API không trả về dữ liệu hợp lệ");
    }

    const data = runWithHTML(html, isBank);

    // ===== CASE 2: PARSE FAIL =====
    if (!data || Object.keys(data).length === 0) {
      throw new Error("Không parse được dữ liệu");
    }

    // ===== CASE 3: DATA RỖNG =====
    const hasValue = Object.values(data).some((year) =>
      Object.values(year).some((v) => v !== null && v !== "")
    );

    if (!hasValue) {
      throw new Error("Dữ liệu trống");
    }

    debugger;
    renderTable(data, resultDiv, isBank);
  } catch (err) {
    console.error(err);

    errorDiv.innerHTML = `⚠️ ${err.message || "Có lỗi xảy ra"}`;
    errorDiv.classList.remove("hidden");
  }

  loading.classList.add("hidden");
});

// Copy excel
document.getElementById("copyBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  const table = document.querySelector("table");
  if (!table) return;

  const originalText = btn.innerText;

  try {
    // ===== clone + inline style =====
    const clonedTable = table.cloneNode(true);

    clonedTable.querySelectorAll("th, td").forEach((cell) => {
      const style = window.getComputedStyle(cell);

      cell.style.backgroundColor = style.backgroundColor;
      cell.style.color = style.color;
      cell.style.fontWeight = style.fontWeight;
      cell.style.textAlign = style.textAlign;
      cell.style.border = "1px solid #ddd";
      cell.style.padding = "4px";
    });
    clonedTable.style.borderCollapse = "collapse";

    clonedTable.querySelectorAll("th").forEach((th) => {
      th.style.backgroundColor = "#2f80ed";
      th.style.color = "#ffffff";
      th.style.fontWeight = "bold";
    });
    
    clonedTable.querySelectorAll("tbody tr").forEach(ele => {
      const td = ele.querySelector("td");
      td.style.backgroundColor = "#2f80ed";
      td.style.color = "#ffffff";
      td.style.fontWeight = "bold";
    });

    const html = clonedTable.outerHTML;

    let text = "";
    table.querySelectorAll("tr").forEach((row) => {
      const cols = row.querySelectorAll("th, td");
      text +=
        Array.from(cols)
          .map((c) => c.innerText.trim())
          .join("\t") + "\n";
    });

    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);

    // ===== SUCCESS UI =====
    btn.innerText = "✅ Copied";
    btn.style.background = "#2ecc71";
  } catch (err) {
    console.error(err);

    // ===== FAIL UI =====
    btn.innerText = "❌ Failed";
    btn.style.background = "#e74c3c";
  }

  // reset sau 1.5s
  setTimeout(() => {
    btn.innerText = originalText;
    btn.style.background = "";
  }, 1500);
});
