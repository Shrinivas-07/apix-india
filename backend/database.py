"""Compatibility facade forwarding all DB helpers to backend.services.supabase_client."""

from backend.services.supabase_client import (  # noqa: F401
    SUPABASE_KEY,
    SUPABASE_URL,
    USE_SUPABASE,
    fetch_all_raw_fares,
    fetch_all_rows,
    fetch_daily_index_all,
    get_client,
    get_fares_cloud,
    get_index_history_cloud,
    get_latest_index_cloud,
    get_route_averages_cloud,
    get_stats_cloud,
    save_fares_cloud,
    save_index_cloud,
    save_route_daily_avg_cloud,
    supabase_get,
)

if __name__ == "__main__":
    print("Testing Supabase connection...")
    print(f"Using Supabase: {USE_SUPABASE}")
    if USE_SUPABASE:
        stats = get_stats_cloud()
        print("Stats:", stats)
