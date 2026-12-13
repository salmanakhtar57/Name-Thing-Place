export default async function handler(): Promise<Response> {
  return Response.json({
    ok: true,
    aiAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
    liveRooms: false,
  });
}
