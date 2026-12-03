-- 128: el correo que un docente agrega a su clase sirve como invitacion para registrarse; y el codigo de clase no distingue mayusculas.
--   Antes: el docente agregaba el correo (pending_enrollments) pero el alta se rechazaba porque solo valia la invitacion del panel de desarrollador.
--   Ahora tambien vale esa, SOLO si quien invito es docente (o admin) y dueño de la clase. La cuenta nace como estudiante (profiles.role por defecto):
--   la invitacion de un docente nunca crea docentes. La inscripcion la sigue haciendo el disparador auto_enroll_pending.
--   join_classroom_by_code comparaba el codigo guardado contra el escrito en mayusculas: las clases con codigo en minuscula no admitian a nadie.
-- Para deshacer: restaurar public.handle_new_user (063) y public.join_classroom_by_code.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.pending_registrations pr
    WHERE lower(pr.email) = lower(trim(NEW.email)) AND pr.used_at IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.pending_enrollments pe
    JOIN public.classrooms c ON c.id = pe.classroom_id AND c.teacher_id = pe.teacher_id AND c.is_active
    JOIN public.profiles p ON p.id = pe.teacher_id AND p.role IN ('teacher', 'admin')
    WHERE lower(trim(pe.email)) = lower(trim(NEW.email))
  ) THEN
    RAISE EXCEPTION 'Registro no autorizado: este correo no tiene una invitacion pendiente.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.profiles (id, username, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email
  );
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_classroom_by_code(p_join_code text)
RETURNS TABLE(classroom_id uuid, classroom_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_classroom_id UUID;
  v_classroom_name TEXT;
  v_teacher_id UUID;
BEGIN
  SELECT id, name, teacher_id
  INTO v_classroom_id, v_classroom_name, v_teacher_id
  FROM public.classrooms
  WHERE upper(join_code) = upper(trim(p_join_code))
    AND is_active = true;

  IF v_classroom_id IS NULL THEN
    RAISE EXCEPTION 'Código de clase inválido o clase inactiva.';
  END IF;

  INSERT INTO public.class_enrollments (classroom_id, student_id, teacher_id)
  VALUES (v_classroom_id, auth.uid(), v_teacher_id)
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT v_classroom_id, v_classroom_name;
END;
$function$;
