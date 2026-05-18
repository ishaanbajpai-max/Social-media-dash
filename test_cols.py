import urllib.request
import csv

def check_sheet(name, url):
    print(f"\n--- {name} ---")
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req) as response:
        lines = [line.decode('utf-8') for line in response.readlines()[:6]]
        reader = csv.reader(lines)
        for i, r in enumerate(reader):
            print(f"Row {i}: {r[:4] if r else []}")

check_sheet("IG", "https://docs.google.com/spreadsheets/d/e/2PACX-1vTGjhKSKwnNuq5rl79bqsQGAP7hLIrKqThe9_K6n1KsFvpo7Gk5VKKyuDmHsR22HFzGv4dZtdsJ5XE9/pub?gid=173851030&single=true&output=csv")
check_sheet("LI", "https://docs.google.com/spreadsheets/d/e/2PACX-1vTGjhKSKwnNuq5rl79bqsQGAP7hLIrKqThe9_K6n1KsFvpo7Gk5VKKyuDmHsR22HFzGv4dZtdsJ5XE9/pub?gid=192318908&single=true&output=csv")
