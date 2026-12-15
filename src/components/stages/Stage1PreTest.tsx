import { Quiz,type FormProps } from '../../course/Quiz';
import { PRETEST_QUESTIONS } from '../../data/preTestData';
export function Stage1PreTest(props:FormProps){
  return <Quiz {...props} questions={PRETEST_QUESTIONS}/>;
}
